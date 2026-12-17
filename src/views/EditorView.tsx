import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Film,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  SkipBack,
  SkipForward,
  Square,
  Subtitles,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AspectRatio,
  CharacterAnimation,
  CharacterAsset,
  CharacterPosition,
  ImageMotion,
  MusicTrack,
  Project,
  Scene,
  SceneTransition,
  ServerCapabilities,
  StockClip,
  StudioSettings,
  SubtitlePosition,
  VideoQuality,
} from '../types';
import {
  aspectDimensions,
  createEmptyScene,
  formatDurationShort,
  formatTime,
  totalProjectDuration,
  uid,
} from '../lib/format';
import { probeAudioDuration, probeVideoDuration, resolvePlayableUrl, saveBlob } from '../lib/storage';
import { speakText, stopSpeech, type BrowserVoiceInfo } from '../lib/speech';
import { useResolvedMedia } from '../hooks/useResolvedMedia';
import { CharacterAvatar } from '../components/CharacterAvatar';
import { QuickStockModal } from '../components/QuickStockModal';

interface EditorViewProps {
  project: Project;
  settings: StudioSettings;
  characters: CharacterAsset[];
  musicLibrary: MusicTrack[];
  voices: BrowserVoiceInfo[];
  server: ServerCapabilities;
  selectedSceneId: string;
  onSelectScene: (id: string) => void;
  onUpdateProject: (updater: (prev: Project) => Project) => void;
  onAddMusicTrack: (track: MusicTrack) => void;
  onOpenExport: () => void;
  onNotify: (msg: string) => void;
}

type InspectorTab = 'scene' | 'voice' | 'subtitles' | 'music';

const SceneThumb: React.FC<{ scene: Scene }> = ({ scene }) => {
  const src = useResolvedMedia(scene.mediaUrl);
  if (scene.mediaType === 'image' && src) {
    return <img src={src} alt={scene.title} className="h-full w-full object-cover" />;
  }
  if (scene.mediaType === 'video') {
    if (scene.mediaThumb) {
      return <img src={scene.mediaThumb} alt={scene.title} referrerPolicy="no-referrer" className="h-full w-full object-cover" />;
    }
    if (src) {
      return <video src={src} muted playsInline preload="metadata" className="h-full w-full object-cover" />;
    }
  }
  return (
    <div className="flex h-full w-full items-center justify-center bg-[#0D1018] text-slate-600">
      <Film className="w-5 h-5" />
    </div>
  );
};

export const EditorView: React.FC<EditorViewProps> = ({
  project,
  settings,
  characters,
  musicLibrary,
  voices,
  server,
  selectedSceneId,
  onSelectScene,
  onUpdateProject,
  onAddMusicTrack,
  onOpenExport,
  onNotify,
}) => {
  const [tab, setTab] = useState<InspectorTab>('scene');
  const [stockOpen, setStockOpen] = useState(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [sceneElapsed, setSceneElapsed] = useState(0);
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [bgmMuted, setBgmMuted] = useState(false);
  const [previewingMusicId, setPreviewingMusicId] = useState<string | null>(null);

  // Inline mic recording state
  const [recordingMic, setRecordingMic] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);

  // Drag reorder state
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Refs
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const sceneAudioRef = useRef<HTMLAudioElement>(null);
  const bgmAudioRef = useRef<HTMLAudioElement>(null);
  const musicSampleRef = useRef<HTMLAudioElement>(null);

  const sceneIndex = Math.max(
    0,
    project.scenes.findIndex((s) => s.id === selectedSceneId)
  );
  const activeScene: Scene | undefined = project.scenes[sceneIndex] || project.scenes[0];

  const resolvedMediaUrl = useResolvedMedia(activeScene?.mediaUrl);
  const resolvedAudioUrl = useResolvedMedia(activeScene?.audioUrl);
  const resolvedMusicUrl = useResolvedMedia(project.music.url);

  const activeCharacter = useMemo(
    () => characters.find((c) => c.id === activeScene?.character?.characterId),
    [characters, activeScene?.character?.characterId]
  );

  const totalDur = totalProjectDuration(project);
  const offsetBeforeActive = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < sceneIndex; i++) {
      sum += Math.max(1.5, project.scenes[i]?.duration || 0);
    }
    return sum;
  }, [project.scenes, sceneIndex]);

  const currentGlobalTime = offsetBeforeActive + sceneElapsed;

  const usedStockUrls = useMemo(() => {
    const s = new Set<string>();
    for (const sc of project.scenes) {
      if (sc.mediaUrl) s.add(sc.mediaUrl);
    }
    return s;
  }, [project.scenes]);

  // Stop playback when unmounting
  useEffect(() => {
    const sampleEl = musicSampleRef.current;
    return () => {
      stopSpeech();
      sampleEl?.pause();
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
    };
  }, []);

  // Playback timer loop
  useEffect(() => {
    if (!isPlaying || !activeScene) return;
    const startTs = performance.now() - sceneElapsed * 1000;
    const dur = Math.max(1.5, activeScene.duration);
    const interval = window.setInterval(() => {
      const next = (performance.now() - startTs) / 1000;
      if (next >= dur) {
        if (sceneIndex + 1 < project.scenes.length) {
          onSelectScene(project.scenes[sceneIndex + 1].id);
          setSceneElapsed(0);
        } else {
          setIsPlaying(false);
          setSceneElapsed(0);
          stopSpeech();
        }
      } else {
        setSceneElapsed(next);
      }
    }, 60);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, activeScene?.id, activeScene?.duration, sceneIndex, project.scenes.length]);

  // Sync video, scene audio, speech synthesis, and BGM on play/scene change
  useEffect(() => {
    const vid = previewVideoRef.current;
    const aud = sceneAudioRef.current;
    const bgm = bgmAudioRef.current;

    if (!isPlaying) {
      vid?.pause();
      if (aud) {
        aud.pause();
        aud.currentTime = 0;
      }
      if (bgm) {
        bgm.pause();
      }
      stopSpeech();
      return;
    }

    if (vid && activeScene?.mediaType === 'video') {
      vid.currentTime = 0;
      void vid.play().catch(() => undefined);
    }

    if (bgm && resolvedMusicUrl && !bgmMuted) {
      bgm.volume = Math.max(0, Math.min(1, project.music.volume ?? 0.22));
      void bgm.play().catch(() => undefined);
    } else if (bgm) {
      bgm.pause();
    }

    stopSpeech();
    if (resolvedAudioUrl && aud) {
      aud.currentTime = 0;
      void aud.play().catch(() => undefined);
    } else if (speechEnabled && activeScene?.narration.trim()) {
      speakText({
        text: activeScene.narration,
        language: project.language,
        voiceName: activeScene.voiceName || settings.defaultVoiceName,
        rate: activeScene.voiceRate ?? 1,
        pitch: activeScene.voicePitch ?? 1,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, activeScene?.id, resolvedMediaUrl, resolvedAudioUrl, resolvedMusicUrl, bgmMuted, speechEnabled]);

  useEffect(() => {
    if (bgmAudioRef.current) {
      bgmAudioRef.current.volume = bgmMuted ? 0 : Math.max(0, Math.min(1, project.music.volume ?? 0.22));
    }
  }, [project.music.volume, bgmMuted]);

  const updateActiveScene = (patch: Partial<Scene>) => {
    if (!activeScene) return;
    onUpdateProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === activeScene.id ? { ...s, ...patch } : s)),
    }));
  };

  const handleStop = () => {
    setIsPlaying(false);
    setSceneElapsed(0);
    stopSpeech();
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause();
      bgmAudioRef.current.currentTime = 0;
    }
  };

  const handleSeekGlobal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    let cursor = 0;
    for (let i = 0; i < project.scenes.length; i++) {
      const d = Math.max(1.5, project.scenes[i].duration);
      if (val <= cursor + d || i === project.scenes.length - 1) {
        onSelectScene(project.scenes[i].id);
        setSceneElapsed(Math.max(0, Math.min(d, val - cursor)));
        return;
      }
      cursor += d;
    }
  };

  const handleAddScene = () => {
    const next = createEmptyScene(project.scenes.length, settings);
    onUpdateProject((prev) => ({ ...prev, scenes: [...prev.scenes, next] }));
    onSelectScene(next.id);
  };

  const handleDuplicateScene = () => {
    if (!activeScene) return;
    const copy: Scene = { ...activeScene, id: uid('sc'), title: `${activeScene.title} (Copy)` };
    onUpdateProject((prev) => {
      const arr = [...prev.scenes];
      arr.splice(sceneIndex + 1, 0, copy);
      return { ...prev, scenes: arr };
    });
    onSelectScene(copy.id);
  };

  const handleDeleteScene = () => {
    if (!activeScene || project.scenes.length <= 1) {
      onNotify('A video project needs at least one scene.');
      return;
    }
    handleStop();
    const remaining = project.scenes.filter((s) => s.id !== activeScene.id);
    onUpdateProject((prev) => ({ ...prev, scenes: prev.scenes.filter((s) => s.id !== activeScene.id) }));
    const nextSel = remaining[Math.max(0, sceneIndex - 1)];
    if (nextSel) onSelectScene(nextSel.id);
  };

  const moveScene = (from: number, to: number) => {
    if (to < 0 || to >= project.scenes.length || from === to) return;
    onUpdateProject((prev) => {
      const arr = [...prev.scenes];
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
      return { ...prev, scenes: arr };
    });
  };

  const handleUploadSceneMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeScene) return;
    e.target.value = '';
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      onNotify('Please choose an MP4, WebM, MOV video or PNG/JPG/WebP image.');
      return;
    }
    const idbUrl = await saveBlob(file);
    const patch: Partial<Scene> = {
      mediaType: isVideo ? 'video' : 'image',
      mediaUrl: idbUrl,
      mediaThumb: undefined,
      mediaTitle: file.name,
      mediaSource: 'Uploaded file',
      mediaAttribution: undefined,
      motion: isImage ? (activeScene.motion === 'none' ? 'zoom-in' : activeScene.motion) : 'none',
    };
    if (isVideo) {
      const d = await probeVideoDuration(file);
      if (d > 1 && d <= 60) patch.duration = Math.round(d * 10) / 10;
    }
    updateActiveScene(patch);
  };

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(
      (f) => f.type.startsWith('video/') || f.type.startsWith('image/')
    );
    e.target.value = '';
    if (files.length === 0) return;

    const prepared: Array<{ url: string; name: string; type: 'video' | 'image'; dur?: number }> = [];
    for (const f of files) {
      const url = await saveBlob(f);
      const isVid = f.type.startsWith('video/');
      const dur = isVid ? await probeVideoDuration(f) : undefined;
      prepared.push({ url, name: f.name, type: isVid ? 'video' : 'image', dur });
    }

    onUpdateProject((prev) => {
      const nextScenes = [...prev.scenes];
      for (let i = 0; i < prepared.length; i++) {
        const p = prepared[i];
        if (i < nextScenes.length) {
          nextScenes[i] = {
            ...nextScenes[i],
            mediaType: p.type,
            mediaUrl: p.url,
            mediaThumb: undefined,
            mediaTitle: p.name,
            mediaSource: 'Uploaded file',
            mediaAttribution: undefined,
            motion: p.type === 'image' ? 'zoom-in' : 'none',
          };
        } else {
          const sc = createEmptyScene(nextScenes.length, settings);
          sc.title = p.name.replace(/\.[^.]+$/, '').slice(0, 36);
          sc.mediaType = p.type;
          sc.mediaUrl = p.url;
          sc.mediaTitle = p.name;
          sc.mediaSource = 'Uploaded file';
          sc.motion = p.type === 'image' ? 'zoom-in' : 'none';
          if (p.dur && p.dur >= 1.5 && p.dur <= 60) sc.duration = Math.round(p.dur * 10) / 10;
          nextScenes.push(sc);
        }
      }
      return { ...prev, scenes: nextScenes };
    });
    onNotify(`Added ${prepared.length} uploaded ${prepared.length === 1 ? 'clip' : 'clips'} across your timeline.`);
  };

  const handleUploadSceneAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeScene) return;
    e.target.value = '';
    if (!file.type.startsWith('audio/')) {
      onNotify('Upload an MP3, WAV, M4A, OGG, or WebM audio file.');
      return;
    }
    const idbUrl = await saveBlob(file);
    const dur = await probeAudioDuration(file);
    updateActiveScene({
      audioUrl: idbUrl,
      audioLabel: file.name.replace(/\.[^.]+$/, ''),
      audioDuration: dur || undefined,
      ...(dur > activeScene.duration ? { duration: Math.min(120, Math.ceil((dur + 0.3) * 10) / 10) } : {}),
    });
    onNotify('Voice audio attached and synced to scene.');
  };

  const handleToggleMicRecord = async () => {
    if (!activeScene) return;
    if (recordingMic) {
      if (recTimerRef.current) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      recorderRef.current?.stop();
      setRecordingMic(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Microphone recording is unavailable in this browser.');
      return;
    }
    try {
      handleStop();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recChunksRef.current = [];
      const targetId = activeScene.id;
      const startedAt = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: mime || 'audio/webm' });
        const idbUrl = await saveBlob(blob);
        const probed = await probeAudioDuration(blob);
        const dur = probed || Math.max(1, (Date.now() - startedAt) / 1000);
        onUpdateProject((prev) => ({
          ...prev,
          scenes: prev.scenes.map((s) =>
            s.id === targetId
              ? {
                  ...s,
                  audioUrl: idbUrl,
                  audioLabel: 'Mic recording',
                  audioDuration: dur,
                  duration: dur > s.duration ? Math.min(120, Math.ceil((dur + 0.3) * 10) / 10) : s.duration,
                }
              : s
          ),
        }));
        onNotify('Voiceover recorded and attached to scene.');
      };
      recorderRef.current = rec;
      rec.start(200);
      setRecSeconds(0);
      setRecordingMic(true);
      recTimerRef.current = window.setInterval(() => setRecSeconds((n) => n + 1), 1000);
    } catch {
      onNotify('Microphone permission denied. Upload an MP3/WAV file instead.');
    }
  };

  const handleUploadMusic = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!file.type.startsWith('audio/')) {
      onNotify('Please upload an MP3, WAV, M4A, or OGG music track.');
      return;
    }
    const idbUrl = await saveBlob(file);
    const dur = await probeAudioDuration(file);
    const track: MusicTrack = {
      id: uid('bgm'),
      title: file.name.replace(/\.[^.]+$/, '').slice(0, 40),
      category: 'Uploaded',
      url: idbUrl,
      duration: Math.round(dur || 30),
      bpm: 0,
      license: 'User-uploaded audio',
    };
    onAddMusicTrack(track);
    onUpdateProject((prev) => ({
      ...prev,
      music: { ...prev.music, trackId: track.id, title: track.title, url: track.url },
    }));
  };

  const handlePickStockClip = (clip: StockClip) => {
    if (!activeScene) return;
    updateActiveScene({
      mediaType: 'video',
      mediaUrl: server.available ? clip.proxyUrl : clip.videoUrl,
      mediaThumb: clip.thumbnail,
      mediaTitle: clip.title,
      mediaSource: clip.source,
      mediaAttribution: `${clip.author} · ${clip.license}`,
      motion: 'none',
    });
    setStockOpen(false);
    onNotify(`Updated clip for ${activeScene.title}.`);
  };

  const toggleMusicSample = async (track: MusicTrack) => {
    const el = musicSampleRef.current;
    if (!el) return;
    if (previewingMusicId === track.id) {
      el.pause();
      setPreviewingMusicId(null);
      return;
    }
    const src = await resolvePlayableUrl(track.url);
    if (!src || !musicSampleRef.current) {
      setPreviewingMusicId(null);
      onNotify('Could not load this music track for preview.');
      return;
    }
    el.pause();
    el.src = src;
    el.currentTime = 0;
    el.volume = 0.5;
    try {
      await el.play();
      setPreviewingMusicId(track.id);
    } catch {
      setPreviewingMusicId(null);
    }
  };

  if (!activeScene) return null;

  const dims = aspectDimensions(project.aspectRatio);
  const transitionClass =
    sceneIndex > 0 && activeScene.transition === 'fade'
      ? 'animate-scene-fade'
      : sceneIndex > 0 && (activeScene.transition === 'slideleft' || activeScene.transition === 'wipeleft')
      ? 'animate-scene-slide'
      : sceneIndex > 0 && activeScene.transition === 'circleopen'
      ? 'animate-scene-zoom'
      : '';

  const motionAnimStyle: React.CSSProperties | undefined =
    isPlaying && activeScene.mediaType === 'image' && activeScene.motion !== 'none'
      ? {
          animation: `${
            activeScene.motion === 'zoom-out'
              ? 'kenBurnsZoomOut'
              : activeScene.motion === 'pan-right' || activeScene.motion === 'pan-left'
              ? 'kenBurnsPanRight'
              : 'kenBurnsZoomIn'
          } ${activeScene.duration}s linear forwards`,
        }
      : undefined;

  const charAnimClass = !activeScene.character
    ? ''
    : activeScene.character.animation === 'talk' && isPlaying
    ? 'animate-char-talk'
    : activeScene.character.animation === 'float'
    ? 'animate-char-float'
    : activeScene.character.animation === 'slide'
    ? 'animate-char-enter'
    : '';

  return (
    <div className="flex flex-col gap-4 pb-8">
      {/* Hidden audio elements */}
      <audio ref={sceneAudioRef} src={resolvedAudioUrl} preload="auto" />
      <audio ref={bgmAudioRef} src={resolvedMusicUrl} loop preload="auto" />
      <audio ref={musicSampleRef} onEnded={() => setPreviewingMusicId(null)} />
      <input ref={mediaInputRef} type="file" accept="video/*,image/*" onChange={(e) => void handleUploadSceneMedia(e)} className="hidden" />
      <input ref={bulkInputRef} type="file" accept="video/*,image/*" multiple onChange={(e) => void handleBulkUpload(e)} className="hidden" />
      <input ref={audioInputRef} type="file" accept="audio/*" onChange={(e) => void handleUploadSceneAudio(e)} className="hidden" />
      <input ref={musicInputRef} type="file" accept="audio/*" onChange={(e) => void handleUploadMusic(e)} className="hidden" />

      {/* Editor Sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#22293D] bg-[#111520] px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <input
            type="text"
            value={project.title}
            onChange={(e) => onUpdateProject((prev) => ({ ...prev, title: e.target.value }))}
            maxLength={80}
            aria-label="Project title"
            className="min-w-0 max-w-xs flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-slate-100 hover:border-[#262F47] focus:border-violet-500 focus:bg-[#161B29]"
          />
          <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0">
            Auto-saved locally
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5 rounded-lg bg-[#0D1018] p-0.5 border border-[#20273A]">
            {(['9:16', '16:9', '1:1'] as AspectRatio[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onUpdateProject((prev) => ({ ...prev, aspectRatio: r }))}
                className={`rounded-md px-2.5 py-1 text-xs font-mono cursor-pointer whitespace-nowrap shrink-0 ${
                  project.aspectRatio === r ? 'bg-[#1D2438] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              handleStop();
              onOpenExport();
            }}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export MP4
          </button>
        </div>
      </div>

      {/* Main Split: Preview Stage + Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
        {/* Preview Stage */}
        <section className="xl:col-span-7 flex flex-col rounded-xl border border-[#22293D] bg-[#111520] p-4">
          <div className="flex items-center justify-center rounded-xl bg-[#07090E] p-3 sm:p-5 min-h-[320px] sm:min-h-[420px]">
            <div
              key={activeScene.id}
              className={`relative overflow-hidden rounded-lg border border-[#1E2436] bg-[#0D1018] ${dims.css} ${
                project.aspectRatio === '9:16'
                  ? 'h-[390px] sm:h-[440px] w-auto'
                  : project.aspectRatio === '1:1'
                  ? 'h-[340px] sm:h-[410px] w-auto'
                  : 'w-full max-w-[680px]'
              } ${transitionClass}`}
            >
              {/* Video / Image / Empty Clip */}
              {activeScene.mediaType === 'video' && resolvedMediaUrl ? (
                <video
                  ref={previewVideoRef}
                  src={resolvedMediaUrl}
                  poster={activeScene.mediaThumb || undefined}
                  muted
                  loop
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : activeScene.mediaType === 'image' && resolvedMediaUrl ? (
                <img
                  src={resolvedMediaUrl}
                  alt={activeScene.title}
                  style={motionAnimStyle}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <Film className="w-8 h-8 text-slate-600" />
                  <div>
                    <p className="text-sm font-medium text-slate-300">No clip assigned to {activeScene.title}</p>
                    <p className="mt-1 text-xs text-slate-500 max-w-xs">
                      {activeScene.visualDescription || 'Add a free stock video or upload your own clip from your device.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStockOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      Find Free Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Clip
                    </button>
                  </div>
                </div>
              )}

              {/* Subtle readability scrim when subtitles visible */}
              {project.subtitles.enabled && activeScene.subtitleText.trim() && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 h-28 ${
                    project.subtitles.position === 'top'
                      ? 'top-0 bg-gradient-to-b from-black/55 to-transparent'
                      : project.subtitles.position === 'bottom'
                      ? 'bottom-0 bg-gradient-to-t from-black/60 to-transparent'
                      : 'hidden'
                  }`}
                />
              )}

              {/* Character Overlay */}
              {activeCharacter && activeScene.character && (
                <div
                  className={`pointer-events-none absolute overflow-hidden rounded-xl ${charAnimClass} ${
                    activeScene.character.position === 'left'
                      ? 'left-[4%]'
                      : activeScene.character.position === 'center'
                      ? 'left-1/2 -translate-x-1/2'
                      : 'right-[4%]'
                  }`}
                  style={{
                    height: `${Math.round(activeScene.character.scale * 100)}%`,
                    aspectRatio: '3 / 4',
                    bottom:
                      project.subtitles.enabled && project.subtitles.position === 'bottom' ? '17%' : '4%',
                  }}
                >
                  <CharacterAvatar
                    character={activeCharacter}
                    transparent
                    talking={isPlaying && activeScene.narration.trim().length > 0}
                    className={
                      activeCharacter.kind === 'svg-2d'
                        ? 'h-full w-full object-contain'
                        : 'h-full w-full object-cover object-top rounded-xl border border-white/15'
                    }
                  />
                </div>
              )}

              {/* Live Subtitle Overlay */}
              {project.subtitles.enabled && activeScene.subtitleText.trim() && (
                <div
                  className={`pointer-events-none absolute inset-x-[6%] flex justify-center ${
                    project.subtitles.position === 'top'
                      ? 'top-[7%]'
                      : project.subtitles.position === 'center'
                      ? 'top-1/2 -translate-y-1/2'
                      : 'bottom-[7%]'
                  }`}
                >
                  <p
                    className="max-w-full rounded-lg px-3 py-1.5 text-center leading-snug break-words"
                    style={{
                      color: project.subtitles.textColor,
                      backgroundColor: hexWithAlpha(project.subtitles.bgColor, project.subtitles.bgOpacity),
                      fontSize: `${Math.max(12, Math.round(project.subtitles.fontSize * (project.aspectRatio === '9:16' ? 0.42 : 0.56)))}px`,
                      fontWeight: project.subtitles.bold ? 700 : 500,
                    }}
                  >
                    {activeScene.subtitleText}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Transport Controls */}
          <div className="mt-4 space-y-2.5">
            <input
              type="range"
              min={0}
              max={Math.max(1, totalDur)}
              step={0.1}
              value={Math.min(totalDur, currentGlobalTime)}
              onChange={handleSeekGlobal}
              aria-label="Timeline playback position"
              className="w-full accent-violet-600 cursor-pointer"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (sceneIndex > 0) {
                      onSelectScene(project.scenes[sceneIndex - 1].id);
                      setSceneElapsed(0);
                    }
                  }}
                  disabled={sceneIndex === 0}
                  className="rounded-lg border border-[#262F47] bg-[#161B29] p-2 text-slate-200 hover:bg-[#1E2538] disabled:opacity-40 cursor-pointer"
                  aria-label="Previous scene"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying ? 'Pause' : 'Preview'}
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  className="rounded-lg border border-[#262F47] bg-[#161B29] p-2 text-slate-200 hover:bg-[#1E2538] cursor-pointer"
                  aria-label="Stop preview"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (sceneIndex + 1 < project.scenes.length) {
                      onSelectScene(project.scenes[sceneIndex + 1].id);
                      setSceneElapsed(0);
                    }
                  }}
                  disabled={sceneIndex >= project.scenes.length - 1}
                  className="rounded-lg border border-[#262F47] bg-[#161B29] p-2 text-slate-200 hover:bg-[#1E2538] disabled:opacity-40 cursor-pointer"
                  aria-label="Next scene"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono tabular-nums text-slate-300">
                  {formatTime(currentGlobalTime)} / {formatTime(totalDur)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSpeechEnabled((v) => !v);
                    if (speechEnabled) stopSpeech();
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 cursor-pointer ${
                    speechEnabled ? 'text-violet-300 bg-violet-500/10' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="Toggle browser SpeechSynthesis narration in preview"
                >
                  {speechEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  Speech
                </button>
                <button
                  type="button"
                  onClick={() => setBgmMuted((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 cursor-pointer ${
                    !bgmMuted && project.music.url ? 'text-blue-300 bg-blue-500/10' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="Mute background music"
                >
                  <Music className="w-3.5 h-3.5" />
                  Music
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Tabbed Inspector */}
        <section className="xl:col-span-5 flex flex-col rounded-xl border border-[#22293D] bg-[#111520] overflow-hidden">
          <div className="grid grid-cols-4 border-b border-[#1E2538] bg-[#0D1018]">
            {(
              [
                { id: 'scene', label: 'Scene', icon: Film },
                { id: 'voice', label: 'Voice', icon: Mic },
                { id: 'subtitles', label: 'Subtitles', icon: Subtitles },
                { id: 'music', label: 'Music', icon: Music },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center justify-center gap-1.5 py-3 text-xs font-medium border-b-2 transition cursor-pointer whitespace-nowrap ${
                  tab === id
                    ? 'border-violet-500 text-white bg-[#111520]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {label}
              </button>
            ))}
          </div>

          <div className="p-4 sm:p-5 space-y-4 max-h-[540px] overflow-y-auto">
            {tab === 'scene' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400 tabular-nums">
                    Editing scene {sceneIndex + 1} of {project.scenes.length}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Scene title</label>
                  <input
                    type="text"
                    value={activeScene.title}
                    onChange={(e) => updateActiveScene({ title: e.target.value })}
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-sm text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-300">Narration text</label>
                    <button
                      type="button"
                      onClick={() => updateActiveScene({ subtitleText: activeScene.narration })}
                      className="text-[11px] text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Copy to subtitle
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={activeScene.narration}
                    onChange={(e) =>
                      updateActiveScene({
                        narration: e.target.value,
                        ...(activeScene.subtitleText === activeScene.narration
                          ? { subtitleText: e.target.value }
                          : {}),
                      })
                    }
                    placeholder="Write what is spoken during this scene (Hindi or English)..."
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] p-2.5 text-sm text-slate-100"
                  />
                </div>

                {/* Video / Image Clip Controls */}
                <div className="space-y-2 border-t border-[#1E2538] pt-3.5">
                  <span className="block text-xs font-medium text-slate-300">Visual clip</span>
                  {activeScene.mediaType !== 'none' ? (
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-[#161B29] p-2.5 border border-[#262F47]">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-100">
                          {activeScene.mediaTitle || 'Selected media'}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {activeScene.mediaType === 'video' ? 'Video' : 'Image'} · {activeScene.mediaSource || 'Local'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveScene({
                            mediaType: 'none',
                            mediaUrl: undefined,
                            mediaThumb: undefined,
                            mediaTitle: undefined,
                            mediaSource: undefined,
                            mediaAttribution: undefined,
                          })
                        }
                        className="rounded-md p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label="Remove clip"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">No video or image selected yet.</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setStockOpen(true)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer whitespace-nowrap"
                    >
                      <Search className="w-3.5 h-3.5" />
                      Free Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Video / Image
                    </button>
                  </div>
                </div>

                {/* Duration, Motion & Transition */}
                <div className="grid grid-cols-2 gap-3 border-t border-[#1E2538] pt-3.5">
                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <label>Duration</label>
                      <span className="font-mono tabular-nums text-slate-400">{activeScene.duration}s</span>
                    </div>
                    <input
                      type="number"
                      min={1.5}
                      max={120}
                      step={0.5}
                      value={activeScene.duration}
                      onChange={(e) =>
                        updateActiveScene({ duration: Math.max(1.5, Math.min(120, Number(e.target.value) || 5)) })
                      }
                      className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-1.5 text-xs font-mono text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Transition in</label>
                    <select
                      value={activeScene.transition}
                      onChange={(e) => updateActiveScene({ transition: e.target.value as SceneTransition })}
                      className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="none">None (Cut)</option>
                      <option value="fade">Crossfade</option>
                      <option value="slideleft">Slide Left</option>
                      <option value="wipeleft">Wipe Left</option>
                      <option value="circleopen">Zoom / Iris</option>
                    </select>
                  </div>
                </div>

                {activeScene.mediaType === 'image' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Image motion</label>
                    <select
                      value={activeScene.motion}
                      onChange={(e) => updateActiveScene({ motion: e.target.value as ImageMotion })}
                      className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                    >
                      <option value="zoom-in">Slow Zoom In</option>
                      <option value="zoom-out">Slow Zoom Out</option>
                      <option value="pan-right">Pan Left to Right</option>
                      <option value="pan-left">Pan Right to Left</option>
                      <option value="none">Static</option>
                    </select>
                  </div>
                )}

                {/* Visual description & stock query */}
                <div className="space-y-2 border-t border-[#1E2538] pt-3.5">
                  <label className="block text-xs font-medium text-slate-300">Visual description</label>
                  <input
                    type="text"
                    value={activeScene.visualDescription}
                    onChange={(e) => updateActiveScene({ visualDescription: e.target.value })}
                    placeholder="Notes about what should appear in this scene"
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-1.5 text-xs text-slate-200"
                  />
                  <label className="block text-xs font-medium text-slate-400">Stock search keyword</label>
                  <input
                    type="text"
                    value={activeScene.searchQuery}
                    onChange={(e) => updateActiveScene({ searchQuery: e.target.value })}
                    placeholder="e.g. ocean waves"
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-1.5 text-xs text-slate-200"
                  />
                </div>

                {/* Character Overlay */}
                <div className="space-y-2.5 border-t border-[#1E2538] pt-3.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                      <User className="w-3.5 h-3.5" />
                      Character overlay
                    </span>
                    {activeScene.character && (
                      <button
                        type="button"
                        onClick={() => updateActiveScene({ character: undefined })}
                        className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <select
                    value={activeScene.character?.characterId || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        updateActiveScene({ character: undefined });
                      } else {
                        updateActiveScene({
                          character: {
                            characterId: val,
                            position: activeScene.character?.position || 'right',
                            scale: activeScene.character?.scale || 0.28,
                            animation: activeScene.character?.animation || 'float',
                          },
                        });
                      }
                    }}
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                  >
                    <option value="">No character</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.mediaLabel}
                      </option>
                    ))}
                  </select>
                  {activeScene.character && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Position</label>
                        <select
                          value={activeScene.character.position}
                          onChange={(e) =>
                            updateActiveScene({
                              character: { ...activeScene.character!, position: e.target.value as CharacterPosition },
                            })
                          }
                          className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2 py-1.5 text-xs text-slate-100"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Animation</label>
                        <select
                          value={activeScene.character.animation}
                          onChange={(e) =>
                            updateActiveScene({
                              character: { ...activeScene.character!, animation: e.target.value as CharacterAnimation },
                            })
                          }
                          className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2 py-1.5 text-xs text-slate-100"
                        >
                          <option value="float">Float</option>
                          <option value="talk">Talk bob</option>
                          <option value="slide">Slide in</option>
                          <option value="none">Static</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Size {Math.round(activeScene.character.scale * 100)}%
                        </label>
                        <input
                          type="range"
                          min={0.16}
                          max={0.44}
                          step={0.02}
                          value={activeScene.character.scale}
                          onChange={(e) =>
                            updateActiveScene({
                              character: { ...activeScene.character!, scale: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-600 mt-1"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'voice' && (
              <>
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-slate-100">Recorded / uploaded voiceover (included in MP4)</h3>
                  {resolvedAudioUrl ? (
                    <div className="space-y-2 rounded-lg border border-[#262F47] bg-[#161B29] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-emerald-300">
                          {activeScene.audioLabel || 'Attached voice'}
                          {activeScene.audioDuration ? ` · ${activeScene.audioDuration.toFixed(1)}s` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveScene({ audioUrl: undefined, audioLabel: undefined, audioDuration: undefined })
                          }
                          className="text-xs text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                      <audio src={resolvedAudioUrl} controls className="w-full h-8" />
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      No recorded audio file attached to this scene yet.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleMicRecord()}
                      className={`inline-flex flex-1 min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap ${
                        recordingMic ? 'bg-rose-600 hover:bg-rose-500' : 'limko-gradient'
                      }`}
                    >
                      {recordingMic ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      {recordingMic ? `Stop · ${formatTime(recSeconds)}` : 'Record Mic'}
                    </button>
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className="inline-flex flex-1 min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Audio
                    </button>
                  </div>
                </div>

                <div className="space-y-3 border-t border-[#1E2538] pt-4">
                  <h3 className="text-xs font-semibold text-slate-100">Browser SpeechSynthesis (live preview)</h3>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Scene voice</label>
                    <select
                      value={activeScene.voiceName || ''}
                      onChange={(e) => updateActiveScene({ voiceName: e.target.value })}
                      className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                    >
                      <option value="">Default / Auto</option>
                      {voices.map((v) => (
                        <option key={v.voiceURI} value={v.name}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Speed</span>
                        <span className="font-mono tabular-nums">{activeScene.voiceRate.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.6}
                        step={0.05}
                        value={activeScene.voiceRate}
                        onChange={(e) => updateActiveScene({ voiceRate: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Pitch</span>
                        <span className="font-mono tabular-nums">{activeScene.voicePitch.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.5}
                        step={0.05}
                        value={activeScene.voicePitch}
                        onChange={(e) => updateActiveScene({ voicePitch: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      speakText({
                        text: activeScene.narration,
                        language: project.language,
                        voiceName: activeScene.voiceName || settings.defaultVoiceName,
                        rate: activeScene.voiceRate,
                        pitch: activeScene.voicePitch,
                      })
                    }
                    disabled={!activeScene.narration.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E2538] disabled:opacity-50 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Test Scene Speech
                  </button>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    SpeechSynthesis plays live in preview for free. Browsers cannot save it directly to MP4 — use Record Mic or Upload Audio above to embed speech in the exported video.
                  </p>
                </div>
              </>
            )}

            {tab === 'subtitles' && (
              <>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-semibold text-slate-100">Show subtitles in preview & MP4</span>
                  <input
                    type="checkbox"
                    checked={project.subtitles.enabled}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        subtitles: { ...prev.subtitles, enabled: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-violet-600"
                  />
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Subtitle text (Scene {sceneIndex + 1})
                  </label>
                  <textarea
                    rows={3}
                    value={activeScene.subtitleText}
                    onChange={(e) => updateActiveScene({ subtitleText: e.target.value })}
                    placeholder="Edit caption shown during this scene..."
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] p-2.5 text-sm text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-[#1E2538] pt-3.5">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Position</label>
                    <select
                      value={project.subtitles.position}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          subtitles: { ...prev.subtitles, position: e.target.value as SubtitlePosition },
                        }))
                      }
                      className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                    >
                      <option value="bottom">Bottom</option>
                      <option value="center">Center</option>
                      <option value="top">Top</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={project.subtitles.bold}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            subtitles: { ...prev.subtitles, bold: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 accent-violet-600"
                      />
                      Bold captions
                    </label>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1">
                    <span>Font size</span>
                    <span className="font-mono tabular-nums text-slate-400">{project.subtitles.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={52}
                    step={2}
                    value={project.subtitles.fontSize}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        subtitles: { ...prev.subtitles, fontSize: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-violet-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Text color</label>
                    <input
                      type="color"
                      value={project.subtitles.textColor}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          subtitles: { ...prev.subtitles, textColor: e.target.value },
                        }))
                      }
                      className="h-9 w-full rounded-lg border border-[#262F47] bg-[#161B29] p-1 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Box color</label>
                    <input
                      type="color"
                      value={project.subtitles.bgColor}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          subtitles: { ...prev.subtitles, bgColor: e.target.value },
                        }))
                      }
                      className="h-9 w-full rounded-lg border border-[#262F47] bg-[#161B29] p-1 cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1">
                    <span>Background opacity</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {Math.round(project.subtitles.bgOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={project.subtitles.bgOpacity}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        subtitles: { ...prev.subtitles, bgOpacity: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-violet-600"
                  />
                </div>
              </>
            )}

            {tab === 'music' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">Background music</span>
                  {project.music.url && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          music: { ...prev.music, trackId: undefined, title: undefined, url: undefined },
                        }))
                      }
                      className="text-xs text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      Remove music
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {musicLibrary.map((track) => {
                    const selected = project.music.url === track.url;
                    const playingSample = previewingMusicId === track.id;
                    return (
                      <div
                        key={track.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                          selected
                            ? 'border-violet-500/60 bg-violet-500/10'
                            : 'border-[#22293D] bg-[#161B29]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleMusicSample(track)}
                          className="rounded-md p-1.5 text-slate-200 hover:bg-[#232B42] cursor-pointer shrink-0"
                          aria-label={playingSample ? `Pause ${track.title}` : `Preview ${track.title}`}
                        >
                          {playingSample ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-slate-100">{track.title}</p>
                          <p className="text-[11px] text-slate-400">
                            {track.category} · {track.license}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              music: {
                                ...prev.music,
                                trackId: track.id,
                                title: track.title,
                                url: track.url,
                              },
                            }))
                          }
                          className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer shrink-0 ${
                            selected
                              ? 'text-violet-200'
                              : 'border border-[#2D3652] bg-[#111520] text-slate-200 hover:border-violet-500/50'
                          }`}
                        >
                          {selected ? 'Active' : 'Use'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => musicInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#303B59] bg-[#0D1018] py-2 text-xs font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload MP3 / WAV track
                </button>

                {project.music.url && (
                  <div className="space-y-3 border-t border-[#1E2538] pt-3.5">
                    <div>
                      <div className="flex justify-between text-xs text-slate-300 mb-1">
                        <span>Music volume</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {Math.round(project.music.volume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={project.music.volume}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            music: { ...prev.music, volume: Number(e.target.value) },
                          }))
                        }
                        className="w-full accent-violet-600"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-xs text-slate-400 mb-1">
                          <span>Fade in</span>
                          <span className="font-mono tabular-nums">{project.music.fadeIn}s</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={4}
                          step={0.5}
                          value={project.music.fadeIn}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              music: { ...prev.music, fadeIn: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-violet-600"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs text-slate-400 mb-1">
                          <span>Fade out</span>
                          <span className="font-mono tabular-nums">{project.music.fadeOut}s</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={4}
                          step={0.5}
                          value={project.music.fadeOut}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              music: { ...prev.music, fadeOut: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-violet-600"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="border-t border-[#1E2538] pt-3.5">
                  <label className="block text-xs font-medium text-slate-300 mb-1">Export quality</label>
                  <select
                    value={project.quality}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({ ...prev, quality: e.target.value as VideoQuality }))
                    }
                    className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-2 text-xs text-slate-100"
                  >
                    <option value="480p">480p (Fast)</option>
                    <option value="720p">720p HD</option>
                    <option value="1080p">1080p Full HD</option>
                  </select>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Interactive Timeline */}
      <section className="rounded-xl border border-[#22293D] bg-[#111520] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-100">Timeline</h2>
            <span className="text-xs text-slate-400 tabular-nums">
              {project.scenes.length} {project.scenes.length === 1 ? 'scene' : 'scenes'} · {formatDurationShort(totalDur)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => moveScene(sceneIndex, sceneIndex - 1)}
              disabled={sceneIndex === 0}
              className="rounded-lg border border-[#262F47] bg-[#161B29] p-1.5 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
              aria-label="Move scene left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => moveScene(sceneIndex, sceneIndex + 1)}
              disabled={sceneIndex >= project.scenes.length - 1}
              className="rounded-lg border border-[#262F47] bg-[#161B29] p-1.5 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
              aria-label="Move scene right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDuplicateScene}
              className="rounded-lg border border-[#262F47] bg-[#161B29] p-1.5 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Duplicate scene"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDeleteScene}
              disabled={project.scenes.length <= 1}
              className="rounded-lg border border-[#262F47] bg-[#161B29] p-1.5 text-slate-300 hover:text-rose-400 disabled:opacity-40 cursor-pointer"
              aria-label="Delete scene"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => bulkInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Bulk Upload
            </button>
            <button
              type="button"
              onClick={handleAddScene}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Scene
            </button>
          </div>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {project.scenes.map((sc, idx) => {
            const isSelected = sc.id === activeScene.id;
            return (
              <div
                key={sc.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null && dragIndex !== idx) moveScene(dragIndex, idx);
                  setDragIndex(null);
                }}
                onClick={() => {
                  onSelectScene(sc.id);
                  setSceneElapsed(0);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectScene(sc.id);
                    setSceneElapsed(0);
                  }
                }}
                className={`group flex w-44 shrink-0 flex-col overflow-hidden rounded-lg border text-left transition cursor-pointer ${
                  isSelected
                    ? 'border-violet-500 bg-[#171C2E]'
                    : 'border-[#22293D] bg-[#0D1018] hover:border-[#344061]'
                }`}
              >
                <div className="relative aspect-video w-full overflow-hidden bg-black">
                  <SceneThumb scene={sc} />
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-100">
                    {idx + 1}
                  </span>
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-100">
                    {sc.duration}s
                  </span>
                </div>
                <div className="p-2 space-y-1.5">
                  <p className="truncate text-xs font-medium text-slate-100">{sc.title}</p>
                  {/* Track presence indicators */}
                  <div className="flex items-center gap-1" aria-label="Scene tracks">
                    <span
                      className={`h-1 flex-1 rounded-full ${sc.mediaType !== 'none' ? 'bg-blue-400' : 'bg-[#20273B]'}`}
                      title={sc.mediaType !== 'none' ? 'Visual clip ready' : 'No clip'}
                    />
                    <span
                      className={`h-1 flex-1 rounded-full ${
                        sc.audioUrl ? 'bg-emerald-400' : sc.narration.trim() ? 'bg-violet-400/70' : 'bg-[#20273B]'
                      }`}
                      title={sc.audioUrl ? 'Recorded voiceover' : sc.narration.trim() ? 'Speech preview' : 'No voice'}
                    />
                    <span
                      className={`h-1 flex-1 rounded-full ${
                        project.subtitles.enabled && sc.subtitleText.trim() ? 'bg-amber-300/80' : 'bg-[#20273B]'
                      }`}
                      title="Subtitle"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {project.music.url && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-500/25 bg-blue-950/20 px-3 py-1.5 text-xs text-blue-200">
            <span className="inline-flex items-center gap-2 truncate">
              <Music className="w-3.5 h-3.5 text-blue-300 shrink-0" />
              <span className="truncate">{project.music.title || 'Background music'}</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-blue-300/80 whitespace-nowrap shrink-0">
              Vol {Math.round(project.music.volume * 100)}% · Fade {project.music.fadeIn}s / {project.music.fadeOut}s
            </span>
          </div>
        )}
      </section>

      <QuickStockModal
        open={stockOpen}
        initialQuery={activeScene.searchQuery || activeScene.title}
        aspectRatio={project.aspectRatio}
        server={server}
        usedUrls={usedStockUrls}
        onSelect={handlePickStockClip}
        onClose={() => setStockOpen(false)}
      />
    </div>
  );
};

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = (hex || '#090B11').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}
