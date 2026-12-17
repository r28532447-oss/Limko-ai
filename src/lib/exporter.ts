import type { CharacterAsset, ExportJobState, Project, Scene, SubtitleStyle } from '../types';
import { ensureServerMediaUrl, resolvePlayableUrl, uploadBlobToServer } from './storage';
import { renderSvgCharacterToPngBlob } from './svgCharacter';

export type ExportProgressCallback = (state: ExportJobState) => void;

function getExportDimensions(ratio: Project['aspectRatio'], quality: Project['quality']): { width: number; height: number } {
  const base = quality === '1080p' ? 1080 : quality === '720p' ? 720 : 480;
  if (ratio === '9:16') return { width: base, height: Math.round((base * 16) / 9 / 2) * 2 };
  if (ratio === '1:1') return { width: base, height: base };
  return { width: Math.round((base * 16) / 9 / 2) * 2, height: base };
}

function safeFileSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'limko-video'
  );
}

// --- Server-Side Native FFmpeg MP4 Export ---
export async function exportViaServer(
  project: Project,
  characters: CharacterAsset[],
  onProgress: ExportProgressCallback,
  signal: AbortSignal
): Promise<void> {
  const charMap = new Map(characters.map((c) => [c.id, c]));
  const uploadedSvgCache = new Map<string, string>();

  onProgress({
    active: true,
    engine: 'server',
    status: 'uploading',
    progress: 3,
    stage: 'Preparing local clips and audio for FFmpeg...',
  });

  const payloadScenes = [];
  for (let i = 0; i < project.scenes.length; i++) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const sc = project.scenes[i];
    onProgress({
      active: true,
      engine: 'server',
      status: 'uploading',
      progress: 3 + Math.round((i / project.scenes.length) * 12),
      stage: `Uploading media for scene ${i + 1} of ${project.scenes.length}...`,
    });

    const mediaUrl = await ensureServerMediaUrl(sc.mediaUrl, `scene_${i}_media`);
    const audioUrl = await ensureServerMediaUrl(sc.audioUrl, `scene_${i}_audio`);

    let characterImageUrl: string | undefined;
    if (sc.character?.characterId) {
      const char = charMap.get(sc.character.characterId);
      if (char) {
        if (char.kind === 'svg-2d' && char.svgConfig) {
          let cached = uploadedSvgCache.get(char.id);
          if (!cached) {
            const png = await renderSvgCharacterToPngBlob(char.svgConfig, true, 2);
            cached = await uploadBlobToServer(png, `${char.id}.png`);
            uploadedSvgCache.set(char.id, cached);
          }
          characterImageUrl = cached;
        } else if (char.imageUrl) {
          characterImageUrl = await ensureServerMediaUrl(char.imageUrl, `char_${char.id}`);
        }
      }
    }

    payloadScenes.push({
      id: sc.id,
      title: sc.title,
      duration: sc.duration,
      mediaUrl,
      mediaType: sc.mediaType,
      motion: sc.motion,
      transition: sc.transition,
      audioUrl,
      subtitleText: sc.subtitleText,
      characterImageUrl,
      characterPosition: sc.character?.position,
      characterScale: sc.character?.scale,
      characterAnimation: sc.character?.animation,
    });
  }

  const musicUrl = project.music.url
    ? await ensureServerMediaUrl(project.music.url, 'background_music')
    : undefined;

  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

  const startRes = await fetch('/api/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: project.title,
      aspectRatio: project.aspectRatio,
      quality: project.quality,
      scenes: payloadScenes,
      subtitles: project.subtitles,
      music: musicUrl
        ? {
            url: musicUrl,
            volume: project.music.volume,
            fadeIn: project.music.fadeIn,
            fadeOut: project.music.fadeOut,
          }
        : undefined,
    }),
    signal,
  });

  const startData = (await startRes.json().catch(() => ({}))) as { jobId?: string; error?: string };
  if (!startRes.ok || !startData.jobId) {
    throw new Error(startData.error || 'Could not start FFmpeg export.');
  }
  const jobId = startData.jobId;

  const onAbort = () => {
    void fetch(`/api/export/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' }).catch(() => undefined);
  };
  signal.addEventListener('abort', onAbort, { once: true });

  try {
    while (!signal.aborted) {
      await new Promise((r) => setTimeout(r, 700));
      if (signal.aborted) break;
      const stRes = await fetch(`/api/export/${encodeURIComponent(jobId)}/status`, { signal });
      const st = (await stRes.json().catch(() => ({}))) as {
        status?: ExportJobState['status'];
        progress?: number;
        stage?: string;
        error?: string;
        downloadUrl?: string;
        fileSize?: number;
        duration?: number;
      };
      if (!stRes.ok) throw new Error(st.error || 'Lost connection to export job.');

      if (st.status === 'done') {
        onProgress({
          active: false,
          engine: 'server',
          jobId,
          status: 'done',
          progress: 100,
          stage: 'MP4 ready to download.',
          downloadUrl: st.downloadUrl,
          downloadFilename: `${safeFileSlug(project.title)}.mp4`,
          fileSize: st.fileSize,
          duration: st.duration,
        });
        return;
      }
      if (st.status === 'error') {
        throw new Error(st.error || 'FFmpeg export failed.');
      }
      if (st.status === 'cancelled') {
        onProgress({ active: false, engine: 'server', jobId, status: 'cancelled', progress: 0, stage: 'Export cancelled.' });
        return;
      }
      const mapped = 15 + Math.round(((st.progress ?? 0) / 100) * 85);
      onProgress({
        active: true,
        engine: 'server',
        jobId,
        status: st.status || 'processing',
        progress: Math.min(99, mapped),
        stage: st.stage || 'Rendering video...',
      });
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

// --- In-Browser Local Export (Canvas 2D + Web Audio + MediaRecorder) ---
function pickBrowserMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image for export.'));
    img.src = src;
  });
}

function loadVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('Could not load video for browser export.'));
    v.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  w: number,
  h: number,
  scale = 1,
  offsetX = 0,
  offsetY = 0
): void {
  const sw = source instanceof HTMLVideoElement ? source.videoWidth || w : source.naturalWidth || w;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight || h : source.naturalHeight || h;
  const baseRatio = Math.max(w / sw, h / sh) * scale;
  const dw = sw * baseRatio;
  const dh = sh * baseRatio;
  const dx = (w - dw) / 2 + offsetX;
  const dy = (h - dh) / 2 + offsetY;
  ctx.drawImage(source, dx, dy, dw, dh);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  w: number,
  h: number,
  style: SubtitleStyle
): void {
  if (!style.enabled || !text.trim()) return;
  const scaleFactor = Math.min(w, h) / 720;
  const fontSize = Math.max(16, Math.round(style.fontSize * scaleFactor));
  ctx.save();
  ctx.font = `${style.bold ? '700' : '500'} ${fontSize}px "Noto Sans Devanagari", "DM Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxWidth = w * 0.84;
  const lines = wrapText(ctx, text, maxWidth).slice(0, 4);
  const lineH = fontSize * 1.32;
  const blockH = lines.length * lineH;
  const padX = fontSize * 0.65;
  const padY = fontSize * 0.36;

  let centerY = h - h * 0.1 - blockH / 2;
  if (style.position === 'top') centerY = h * 0.1 + blockH / 2;
  if (style.position === 'center') centerY = h / 2;

  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
  if (style.bgOpacity > 0.02) {
    ctx.fillStyle = style.bgColor;
    ctx.globalAlpha = style.bgOpacity;
    const rx = (w - widest) / 2 - padX;
    const ry = centerY - blockH / 2 - padY;
    const rw = widest + padX * 2;
    const rh = blockH + padY * 2;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 10);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = style.textColor;
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = style.bgOpacity > 0.2 ? 0 : 8;
  lines.forEach((line, idx) => {
    const y = centerY - blockH / 2 + lineH * (idx + 0.5);
    ctx.fillText(line, w / 2, y);
  });
  ctx.restore();
}

export async function exportViaBrowser(
  project: Project,
  characters: CharacterAsset[],
  onProgress: ExportProgressCallback,
  signal: AbortSignal
): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support MediaRecorder for local video export.');
  }

  const { width, height } = getExportDimensions(project.aspectRatio, project.quality === '1080p' ? '720p' : project.quality);
  const { mimeType, ext } = pickBrowserMimeType();

  onProgress({
    active: true,
    engine: 'browser',
    status: 'processing',
    progress: 2,
    stage: 'Loading scenes in browser...',
  });

  const charMap = new Map(characters.map((c) => [c.id, c]));
  const loaded: Array<{
    scene: Scene;
    media: HTMLImageElement | HTMLVideoElement | null;
    charImg: HTMLImageElement | null;
    audioBuffer: AudioBuffer | null;
  }> = [];

  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();

  async function decodeAudio(url?: string): Promise<AudioBuffer | null> {
    if (!url) return null;
    try {
      const resolved = await resolvePlayableUrl(url);
      if (!resolved) return null;
      const res = await fetch(resolved);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return await audioCtx.decodeAudioData(buf);
    } catch {
      return null;
    }
  }

  for (let i = 0; i < project.scenes.length; i++) {
    if (signal.aborted) {
      await audioCtx.close();
      return;
    }
    const sc = project.scenes[i];
    onProgress({
      active: true,
      engine: 'browser',
      status: 'processing',
      progress: 4 + Math.round((i / project.scenes.length) * 14),
      stage: `Preparing scene ${i + 1} of ${project.scenes.length}...`,
    });

    let media: HTMLImageElement | HTMLVideoElement | null = null;
    const resolvedMedia = await resolvePlayableUrl(sc.mediaUrl);
    if (resolvedMedia && sc.mediaType === 'video') {
      media = await loadVideo(resolvedMedia).catch(() => null);
    } else if (resolvedMedia && sc.mediaType === 'image') {
      media = await loadImage(resolvedMedia).catch(() => null);
    }

    let charImg: HTMLImageElement | null = null;
    if (sc.character?.characterId) {
      const ch = charMap.get(sc.character.characterId);
      if (ch) {
        if (ch.kind === 'svg-2d' && ch.svgConfig) {
          const blob = await renderSvgCharacterToPngBlob(ch.svgConfig, true, 2);
          const u = URL.createObjectURL(blob);
          charImg = await loadImage(u).catch(() => null);
          URL.revokeObjectURL(u);
        } else if (ch.imageUrl && ch.kind !== 'uploaded-video') {
          const ru = await resolvePlayableUrl(ch.imageUrl);
          if (ru) charImg = await loadImage(ru).catch(() => null);
        }
      }
    }

    const audioBuffer = await decodeAudio(sc.audioUrl);
    loaded.push({ scene: sc, media, charImg, audioBuffer });
  }

  const bgmBuffer = await decodeAudio(project.music.url);

  // Schedule audio tracks cleanly
  const totalDur = loaded.reduce((acc, item) => acc + Math.max(1.5, item.scene.duration), 0);
  const startAudioTime = audioCtx.currentTime + 0.08;
  let audioCursor = startAudioTime;
  for (const item of loaded) {
    if (item.audioBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = item.audioBuffer;
      src.connect(dest);
      src.start(audioCursor, 0, Math.min(item.scene.duration, item.audioBuffer.duration));
    }
    audioCursor += Math.max(1.5, item.scene.duration);
  }
  if (bgmBuffer) {
    const bgmSrc = audioCtx.createBufferSource();
    bgmSrc.buffer = bgmBuffer;
    bgmSrc.loop = true;
    const gain = audioCtx.createGain();
    const vol = Math.max(0.02, Math.min(1, project.music.volume || 0.2));
    gain.gain.setValueAtTime(0.0001, startAudioTime);
    gain.gain.linearRampToValueAtTime(vol, startAudioTime + Math.min(project.music.fadeIn, totalDur / 2));
    const fadeOutStart = Math.max(startAudioTime, startAudioTime + totalDur - project.music.fadeOut);
    gain.gain.setValueAtTime(vol, fadeOutStart);
    gain.gain.linearRampToValueAtTime(0.0001, startAudioTime + totalDur);
    bgmSrc.connect(gain);
    gain.connect(dest);
    bgmSrc.start(startAudioTime);
    bgmSrc.stop(startAudioTime + totalDur + 0.05);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    await audioCtx.close();
    throw new Error('Could not initialize 2D canvas.');
  }

  const videoStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: project.quality === '480p' ? 2_200_000 : 4_500_000,
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
  });

  if (audioCtx.state === 'suspended') await audioCtx.resume();
  recorder.start(250);

  let elapsedTotal = 0;
  for (let i = 0; i < loaded.length; i++) {
    const { scene, media, charImg } = loaded[i];
    const dur = Math.max(1.5, scene.duration);
    if (media instanceof HTMLVideoElement) {
      media.currentTime = 0;
      await media.play().catch(() => undefined);
    }

    const sceneStart = performance.now();
    while (!signal.aborted) {
      const localSec = (performance.now() - sceneStart) / 1000;
      if (localSec >= dur) break;
      const frac = localSec / dur;

      ctx.fillStyle = '#0D1018';
      ctx.fillRect(0, 0, width, height);

      if (media) {
        let sc = 1;
        let ox = 0;
        if (scene.mediaType === 'image') {
          if (scene.motion === 'zoom-in') sc = 1 + frac * 0.14;
          if (scene.motion === 'zoom-out') sc = 1.14 - frac * 0.14;
          if (scene.motion === 'pan-right') {
            sc = 1.14;
            ox = (frac - 0.5) * width * 0.1;
          }
          if (scene.motion === 'pan-left') {
            sc = 1.14;
            ox = (0.5 - frac) * width * 0.1;
          }
        }
        drawCover(ctx, media, width, height, sc, ox, 0);
      }

      if (charImg && scene.character) {
        const chH = height * Math.max(0.14, Math.min(0.46, scene.character.scale));
        const chW = chH * (charImg.naturalWidth / Math.max(1, charImg.naturalHeight));
        const padX = width * 0.04;
        const padY = height * (project.subtitles.enabled && project.subtitles.position === 'bottom' ? 0.17 : 0.04);
        const cx =
          scene.character.position === 'left'
            ? padX
            : scene.character.position === 'center'
            ? (width - chW) / 2
            : width - chW - padX;
        let cy = height - chH - padY;
        if (scene.character.animation === 'float') cy += Math.sin((localSec * Math.PI * 2) / 3) * 6;
        if (scene.character.animation === 'talk') cy += Math.sin((localSec * Math.PI * 2) / 0.65) * 5;
        if (scene.character.animation === 'slide' && localSec < 0.45) cy += (1 - localSec / 0.45) * 40;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cx, cy, chW, chH, 14);
        ctx.clip();
        ctx.drawImage(charImg, cx, cy, chW, chH);
        ctx.restore();
      }

      // Transition fade-in
      if (i > 0 && scene.transition !== 'none' && localSec < 0.4) {
        ctx.fillStyle = `rgba(9,11,17,${(1 - localSec / 0.4).toFixed(2)})`;
        ctx.fillRect(0, 0, width, height);
      }

      drawSubtitle(ctx, scene.subtitleText, width, height, project.subtitles);

      const overall = Math.min(0.98, (elapsedTotal + localSec) / totalDur);
      onProgress({
        active: true,
        engine: 'browser',
        status: 'processing',
        progress: 18 + Math.round(overall * 80),
        stage: `Recording scene ${i + 1} of ${loaded.length} in browser (${ext.toUpperCase()})...`,
      });

      await new Promise((r) => setTimeout(r, 33));
    }

    if (media instanceof HTMLVideoElement) {
      media.pause();
    }
    elapsedTotal += dur;
    if (signal.aborted) break;
  }

  recorder.stop();
  const finalBlob = await stopPromise;
  await audioCtx.close();

  if (signal.aborted) {
    onProgress({ active: false, engine: 'browser', status: 'cancelled', progress: 0, stage: 'Export cancelled.' });
    return;
  }

  const downloadUrl = URL.createObjectURL(finalBlob);
  onProgress({
    active: false,
    engine: 'browser',
    status: 'done',
    progress: 100,
    stage: ext === 'mp4' ? 'MP4 ready to download.' : 'WebM ready to download (use Server FFmpeg for universal MP4).',
    downloadUrl,
    downloadFilename: `${safeFileSlug(project.title)}.${ext}`,
    fileSize: finalBlob.size,
    duration: Math.round(totalDur * 10) / 10,
  });
}
