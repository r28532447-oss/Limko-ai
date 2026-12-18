import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music,
  Plus,
  RotateCcw,
  Square,
  Subtitles,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import type { AspectRatio, ExportJobState, Scene, ServerCapabilities, StockClip } from './types';
import { BUILTIN_CHARACTERS, BUILTIN_MUSIC } from './data/catalog';
import {
  aspectDimensions,
  createEmptyProject,
  DEFAULT_SETTINGS,
  formatBytes,
  formatDurationShort,
  totalProjectDuration,
} from './lib/format';
import { detectLanguage, FALLBACK_QUERIES, generateScenesFromScript } from './lib/scriptEngine';
import { aspectToOrientation, getMediaIdentity, searchFreeStockVideos } from './lib/stockClient';
import { loadUsedMediaUrls, recordUsedMediaUrls, saveBlob } from './lib/storage';
import { exportViaBrowser, exportViaServer } from './lib/exporter';
import { getBrowserVoices, speakText, stopSpeech, type BrowserVoiceInfo } from './lib/speech';
import { LimkoLogo } from './components/LimkoLogo';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';

type AppPhase = 'input' | 'creating' | 'ready';

interface FetchedThumb {
  id: string;
  src: string;
  mediaType: 'video' | 'image';
}

interface ReadyVideo {
  streamUrl: string;
  downloadUrl: string;
  filename: string;
  aspectRatio: AspectRatio;
  quality: string;
  duration: number;
  fileSize?: number;
  sceneCount: number;
  language: 'en' | 'hi';
  fullScript: string;
  hasSubtitles: boolean;
  hasMusic: boolean;
  hasVoiceover: boolean;
  engine: 'server' | 'browser';
}

const PIPELINE_STEPS = [
  'Analyze text & split into script scenes',
  'Match precise script keywords with free visuals',
  'Sync subtitles, background music & voiceover',
  'Render final MP4 video',
];

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function fetchServerCapabilities(): Promise<ServerCapabilities> {
  try {
    const r = await fetch('/api/health', { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { checked: true, available: false, ffmpeg: false, pexelsConfigured: false };
    const data = (await r.json()) as { ok?: boolean; ffmpeg?: boolean; pexelsConfigured?: boolean };
    return {
      checked: true,
      available: Boolean(data?.ok),
      ffmpeg: Boolean(data?.ffmpeg),
      pexelsConfigured: Boolean(data?.pexelsConfigured),
    };
  } catch {
    return { checked: true, available: false, ffmpeg: false, pexelsConfigured: false };
  }
}

export default function App() {
  const [phase, setPhase] = useState<AppPhase>('input');
  const [text, setText] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [voiceGender, setVoiceGender] = useState<'male-deep' | 'male-host' | 'female-warm'>('male-deep');
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [includeMusic, setIncludeMusic] = useState(false);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('none');

  // Optional voiceover recording
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedAudioLabel, setRecordedAudioLabel] = useState<string | null>(null);
  const [recordingMic, setRecordingMic] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);

  const [progress, setProgress] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [stageText, setStageText] = useState('');
  const [fetchedThumbs, setFetchedThumbs] = useState<FetchedThumb[]>([]);
  const [error, setError] = useState('');

  const [result, setResult] = useState<ReadyVideo | null>(null);
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [readingAloud, setReadingAloud] = useState(false);

  const [voices, setVoices] = useState<BrowserVoiceInfo[]>([]);
  const [server, setServer] = useState<ServerCapabilities>({
    checked: false,
    available: false,
    ffmpeg: false,
    pexelsConfigured: false,
  });

  const abortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    void fetchServerCapabilities().then((caps) => {
      if (mounted) setServer(caps);
    });
    const updateVoices = () => {
      if (mounted) setVoices(getBrowserVoices());
    };
    updateVoices();
    window.speechSynthesis?.addEventListener?.('voiceschanged', updateVoices);
    return () => {
      mounted = false;
      window.speechSynthesis?.removeEventListener?.('voiceschanged', updateVoices);
      abortRef.current?.abort();
      stopSpeech();
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
    };
  }, []);

  // Revoke blob URL on unmount or replace
  useEffect(() => {
    const url = result?.downloadUrl;
    return () => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [result?.downloadUrl]);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const detectedLang = detectLanguage(text);

  const handleResetToInput = () => {
    if (phase === 'creating') return;
    stopSpeech();
    setReadingAloud(false);
    setPreviewingVoice(false);
    setResult(null);
    setError('');
    setFetchedThumbs([]);
    setProgress(0);
    setActiveStep(0);
    setPhase('input');
    window.scrollTo(0, 0);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    stopSpeech();
    setReadingAloud(false);
    setPhase('input');
    setProgress(0);
    setActiveStep(0);
    setFetchedThumbs([]);
    setStageText('');
  };

  // Select best matching browser voice based on voiceGender
  const resolveSelectedVoiceName = (): string => {
    if (voices.length === 0) return '';
    const langFiltered = voices.filter((v) =>
      detectedLang === 'hi' ? v.isHindi || v.lang.toLowerCase() === 'en-in' : v.isEnglish
    );
    const pool = langFiltered.length > 0 ? langFiltered : voices;

    if (voiceGender === 'male-deep' || voiceGender === 'male-host') {
      const maleMatch =
        pool.find((v) => v.genderHint === 'Male' && /deep|david|george|alex|daniel|madhur|prabhat|rishi|hemant|guy|ryan/i.test(v.name)) ||
        pool.find((v) => v.genderHint === 'Male');
      if (maleMatch) return maleMatch.name;
    }
    if (voiceGender === 'female-warm') {
      const femaleMatch =
        pool.find((v) => v.genderHint === 'Female' && /aria|jenny|samantha|victoria|karen|swara|neerja|kavya/i.test(v.name)) ||
        pool.find((v) => v.genderHint === 'Female');
      if (femaleMatch) return femaleMatch.name;
    }
    return pool[0]?.name || '';
  };

  const handleTestVoice = () => {
    if (previewingVoice) {
      stopSpeech();
      setPreviewingVoice(false);
      return;
    }
    const sample =
      detectedLang === 'hi'
        ? 'नमस्ते, यह लिम्को एआई की एडवांस पुरुष आवाज़ का प्रीव्यू है।'
        : 'Hello, this is the advanced natural voice preview from LIMKO AI.';
    const vName = resolveSelectedVoiceName();
    speakText({
      text: sample,
      language: detectedLang,
      voiceName: vName,
      rate: 1.0,
      pitch: voiceGender === 'male-deep' ? 0.85 : 1.0,
      onStart: () => setPreviewingVoice(true),
      onEnd: () => setPreviewingVoice(false),
      onError: () => setPreviewingVoice(false),
    });
  };

  const handleToggleReadAloud = () => {
    if (!result) return;
    if (readingAloud) {
      stopSpeech();
      setReadingAloud(false);
      return;
    }
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      void videoRef.current.play().catch(() => undefined);
    }
    speakText({
      text: result.fullScript,
      language: result.language,
      voiceName: resolveSelectedVoiceName(),
      rate: 1.0,
      pitch: voiceGender === 'male-deep' ? 0.85 : 1.0,
      onStart: () => setReadingAloud(true),
      onEnd: () => setReadingAloud(false),
      onError: () => setReadingAloud(false),
    });
  };

  const handleToggleMicRecord = async () => {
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
      setError('Microphone recording is unavailable in this browser.');
      return;
    }
    try {
      setError('');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: mime || 'audio/webm' });
        const idbUrl = await saveBlob(blob);
        setRecordedAudioUrl(idbUrl);
        setRecordedAudioLabel('Custom Voiceover (Mic)');
      };
      recorderRef.current = rec;
      rec.start(200);
      setRecSeconds(0);
      setRecordingMic(true);
      recTimerRef.current = window.setInterval(() => setRecSeconds((n) => n + 1), 1000);
    } catch {
      setError('Microphone permission denied. You can upload an MP3/WAV file instead.');
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      setError('Please choose an MP3, WAV, M4A, or OGG audio file.');
      return;
    }
    const idbUrl = await saveBlob(file);
    setRecordedAudioUrl(idbUrl);
    setRecordedAudioLabel(file.name.replace(/\.[^.]+$/, '').slice(0, 36));
    setError('');
  };

  const handleCreateVideo = async () => {
    setError('');
    const submitted = text.trim();
    if (!submitted || wordCount < 3) {
      setError('Please write or paste at least a short sentence (3+ words) to create a video.');
      return;
    }

    stopSpeech();
    setReadingAloud(false);
    setPreviewingVoice(false);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    setPhase('creating');
    setProgress(4);
    setActiveStep(0);
    setStageText('Analyzing text and splitting into script scenes...');
    setFetchedThumbs([]);

    try {
      const caps = server.checked ? server : await fetchServerCapabilities();
      if (!server.checked) setServer(caps);
      if (signal.aborted) return;

      const chosenVoiceName = resolveSelectedVoiceName();
      const { scenes, detectedLanguage, extraQueries, scriptSeed } = generateScenesFromScript(
        submitted,
        'auto',
        'balanced',
        {
          ...DEFAULT_SETTINGS,
          defaultVoiceName: chosenVoiceName,
          defaultVoiceRate: 1.0,
          defaultVoicePitch: voiceGender === 'male-deep' ? 0.85 : 1.0,
        },
        chosenVoiceName
      );

      if (scenes.length === 0) {
        throw new Error('Could not split your text into scenes. Add a full stop (.) or line break and try again.');
      }

      // If user recorded or uploaded voice audio, attach it; otherwise automatically generate AI TTS voiceover for each scene
      if (recordedAudioUrl) {
        scenes[0].audioUrl = recordedAudioUrl;
        scenes[0].audioLabel = recordedAudioLabel || 'Voiceover';
      } else {
        for (const sc of scenes) {
          const ttsText = sc.subtitleText || submitted;
          sc.audioUrl = `/api/tts?text=${encodeURIComponent(ttsText)}&lang=${detectedLanguage}`;
          sc.audioLabel = 'AI Narration';
        }
      }

      if (selectedCharacterId !== 'none') {
        const foundChar = BUILTIN_CHARACTERS.find((c) => c.id === selectedCharacterId);
        const charUrl = foundChar?.imageUrl || '/src/assets/images/char_2d_narrator_f_1797510271378.jpg';
        if (charUrl) {
          for (const sc of scenes) {
            sc.characterImageUrl = charUrl;
            sc.characterPosition = 'right';
            sc.characterScale = 0.28;
            sc.characterAnimation = 'talk';
          }
        }
      }

      setProgress(12);
      setActiveStep(1);
      setStageText(`Matching precise script keywords for ${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}...`);

      setProgress(14);
      setActiveStep(1);
      setStageText('Matching script visual scenes...');

      const orientation = aspectToOrientation(aspectRatio);
      const globalUsed = new Set<string>(loadUsedMediaUrls().map(getMediaIdentity).filter(Boolean));
      const currentUsed = new Set<string>();
      const newlyPickedIds: string[] = [];
      const basePage = 1 + (scriptSeed % 3);

      await Promise.all(
        scenes.map(async (sc, i) => {
          if (signal.aborted) return;
          const preferType: 'video' | 'image' = i % 3 === 0 ? 'image' : 'video';
          const seed = (scriptSeed + i * 97) >>> 0;
          const sceneExtra = extraQueries[sc.id] ?? [];
          const emergencyFallback = FALLBACK_QUERIES[(scriptSeed + i * 11 + 5) % FALLBACK_QUERIES.length];
          const queryQueue = Array.from(new Set([sc.searchQuery, ...sceneExtra, emergencyFallback].filter(Boolean))).slice(0, 3);

          let match: StockClip | undefined;
          let fallbackPool: StockClip[] = [];

          for (let qIdx = 0; qIdx < queryQueue.length; qIdx++) {
            if (signal.aborted) return;
            const q = queryQueue[qIdx];
            const page = qIdx === 0 ? basePage : 1;
            try {
              const res = await searchFreeStockVideos({
                query: q,
                orientation,
                source: 'auto',
                mediaType: 'all',
                page,
                perPage: 12,
                serverAvailable: caps.available,
              });
              if (res.clips.length > 0) {
                fallbackPool = [...fallbackPool, ...res.clips];
                const shuffled = seededShuffle(res.clips, seed + qIdx * 19);
                const isAvailable = (c: StockClip) => {
                  const id = getMediaIdentity(c.videoUrl);
                  if (!id || currentUsed.has(id)) return false;
                  return true;
                };
                match = shuffled.find((c) => c.mediaType === preferType && isAvailable(c)) || shuffled.find(isAvailable);
                if (match) break;
              }
            } catch {
              // skip timeout
            }
          }

          if (!match && fallbackPool.length > 0) {
            match = fallbackPool[0];
          }

          if (match) {
            const ident = getMediaIdentity(match.videoUrl);
            if (ident) {
              currentUsed.add(ident);
              globalUsed.add(ident);
              newlyPickedIds.push(ident);
            }
            const resolvedUrl = caps.available ? match.proxyUrl : match.videoUrl;
            sc.mediaType = match.mediaType;
            sc.mediaUrl = resolvedUrl;
            sc.mediaThumb = match.thumbnail || resolvedUrl;
            sc.mediaTitle = match.title;
            sc.mediaSource = match.source;
            sc.mediaAttribution = `${match.author} · ${match.license}`;
            if (match.mediaType === 'video') {
              sc.motion = 'none';
            }
            setFetchedThumbs((prev) => [
              ...prev,
              { id: sc.id, src: sc.mediaThumb || resolvedUrl, mediaType: match.mediaType },
            ]);
          }
        })
      );

      if (newlyPickedIds.length > 0) {
        recordUsedMediaUrls(newlyPickedIds);
      }

      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

      setProgress(48);
      setActiveStep(2);
      setStageText('Syncing subtitles, background music & voiceover...');

      const autoTitle =
        submitted
          .split(/\s+/)
          .slice(0, 5)
          .join(' ')
          .replace(/[.!?।]+$/, '')
          .slice(0, 48) || 'LIMKO Video';

      const exportQuality = caps.ffmpeg ? '720p' : '480p';
      const project = createEmptyProject(autoTitle, DEFAULT_SETTINGS, false);
      project.language = detectedLanguage;
      project.aspectRatio = aspectRatio;
      project.quality = exportQuality;
      project.script = submitted;
      project.scenes = scenes;
      project.subtitles = {
        ...DEFAULT_SETTINGS.defaultSubtitles,
        enabled: includeSubtitles,
      };

      if (includeMusic && BUILTIN_MUSIC.length > 0) {
        const track = BUILTIN_MUSIC[scriptSeed % BUILTIN_MUSIC.length];
        project.music = {
          trackId: track.id,
          title: track.title,
          url: track.url,
          volume: 0.22,
          fadeIn: 1,
          fadeOut: 1.5,
        };
      }

      setProgress(52);
      setActiveStep(3);
      setStageText('Rendering final MP4 video...');

      let finalState: ExportJobState | null = null;
      const handleExportProgress = (st: ExportJobState) => {
        if (st.status === 'done') {
          finalState = st;
          return;
        }
        const pct = 52 + Math.round((Math.max(0, Math.min(100, st.progress)) / 100) * 47);
        setProgress(Math.min(99, pct));
        if (st.stage) setStageText(st.stage);
      };

      if (caps.ffmpeg) {
        await exportViaServer(project, [], handleExportProgress, signal);
      } else {
        await exportViaBrowser(project, [], handleExportProgress, signal);
      }

      if (signal.aborted) return;

      const done = finalState as ExportJobState | null;
      if (!done || !done.downloadUrl) {
        throw new Error('Video finished without a downloadable file. Please try again.');
      }

      const downloadUrl = done.downloadUrl;
      const streamUrl = downloadUrl.startsWith('/api/')
        ? `${downloadUrl}${downloadUrl.includes('?') ? '&' : '?'}inline=1`
        : downloadUrl;

      // Clear text prompt and recorded audio immediately after generation
      setText('');
      setRecordedAudioUrl(null);
      setRecordedAudioLabel(null);
      setProgress(100);
      setResult({
        streamUrl,
        downloadUrl,
        filename: done.downloadFilename || 'limko-video.mp4',
        aspectRatio,
        quality: exportQuality,
        duration: done.duration || totalProjectDuration(project),
        fileSize: done.fileSize,
        sceneCount: scenes.length,
        language: detectedLanguage,
        fullScript: submitted,
        hasSubtitles: includeSubtitles,
        hasMusic: includeMusic && BUILTIN_MUSIC.length > 0,
        hasVoiceover: Boolean(recordedAudioUrl),
        engine: done.engine,
      });
      setPhase('ready');
      window.scrollTo(0, 0);
    } catch (err) {
      if (signal.aborted) {
        setPhase('input');
        return;
      }
      setPhase('input');
      setError(err instanceof Error ? err.message : 'Something went wrong while creating your video. Please try again.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const dims = result ? aspectDimensions(result.aspectRatio) : aspectDimensions(aspectRatio);
  const playerMaxWidth =
    (result?.aspectRatio ?? aspectRatio) === '9:16'
      ? 'max-w-[290px] sm:max-w-[320px]'
      : (result?.aspectRatio ?? aspectRatio) === '1:1'
      ? 'max-w-[380px] sm:max-w-[420px]'
      : 'max-w-full';

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#090B11] text-slate-100">
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[380px] bg-gradient-to-b from-violet-600/12 via-blue-600/6 to-transparent"
        aria-hidden="true"
      />

      {/* Hidden audio input for voiceover upload */}
      <input ref={audioInputRef} type="file" accept="audio/*" onChange={(e) => void handleUploadAudio(e)} className="hidden" />

      {/* Minimal Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#1A2032] bg-[#090B11]/90 px-4 sm:px-6 backdrop-blur">
        <button
          type="button"
          onClick={handleResetToInput}
          disabled={phase === 'creating'}
          className="text-left cursor-pointer disabled:cursor-default"
          aria-label="LIMKO AI Text to Video"
        >
          <LimkoLogo />
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {phase === 'ready' && (
            <button
              type="button"
              onClick={handleResetToInput}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#262F47] bg-[#141927] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/50 hover:text-white transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Video
            </button>
          )}
          <PWAInstallButton variant="header" />
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-8 sm:py-12">
        {/* STATE 1: ADVANCED TEXT TO VIDEO INPUT */}
        {phase === 'input' && (
          <div className="space-y-6">
            <div className="text-center space-y-2">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-50">
                Advanced Text to <span className="limko-gradient-text">Video</span>
              </h1>
              <p className="mx-auto max-w-lg text-sm sm:text-base text-slate-400">
                Script ke hisab se precise background visuals, natural male voice aur embedded voiceover ke sath 1-click MP4 video banayein.
              </p>
            </div>

            <div className="rounded-2xl border border-[#22293D] bg-[#111520] p-4 sm:p-6 space-y-4 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="t2v-input" className="text-xs font-semibold text-slate-300">
                    Your Hindi or English Script / Text
                  </label>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {wordCount > 0
                      ? `${wordCount} ${wordCount === 1 ? 'word' : 'words'} · ${detectedLang === 'hi' ? 'Hindi' : 'English'}`
                      : 'Hindi & English'}
                  </span>
                </div>
                <textarea
                  id="t2v-input"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError('');
                  }}
                  rows={6}
                  placeholder={`Yahan apna text likhein ya paste karein...\n\nHar sentence ya scene ke hisab se exact background visuals automatically match honge.`}
                  className="w-full resize-y rounded-xl border border-[#252E46] bg-[#0B0E17] p-4 text-[15px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!text.trim()) return;
                        const polished = text.trim().split(/\s+/).length < 5
                          ? `${text.trim()} यह कहानी हमें सिखाती है कि जीवन में सच्ची मेहनत और लगन ही सबसे बड़ी ताकत होती है।`
                          : text.trim();
                        setText(polished);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-200 hover:bg-violet-500/25 transition cursor-pointer"
                    >
                      ✨ AI Script Polish
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!text.trim()) return;
                        setText(`रुकिए! ${text.trim()} यकीन मानिए, यह बात आपकी सोच पूरी तरह बदल देगी!`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/15 px-2.5 py-1 text-xs font-medium text-blue-200 hover:bg-blue-500/25 transition cursor-pointer"
                    >
                      🔥 Viral Hook
                    </button>
                  </div>
                  {text.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setText('');
                        setError('');
                      }}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Emotional story presets matching user attachment */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-slate-400">Emotional story templates (Fliki style):</span>
                <div className="flex flex-wrap gap-2">
                  {[
                    {
                      label: '👨‍👦 Papa & Beta Story',
                      text: 'छोटे से बच्चे ने अपने पापा से पूछा। पापा आप मेरे लिए क्या कर सकते हो? पापा मुस्कुराए और बोले। बेटा, मैं अपनी खुशियाँ छोड़ सकता हूँ, लेकिन तुम्हारी मुस्कान नहीं। बच्चे ने पापा को गले लगा लिया। क्योंकि पापा का प्यार शब्दों में नहीं, उनके त्याग में होता है।',
                    },
                    {
                      label: '❤️ Maa ka Pyar',
                      text: 'माँ की ममता का कोई मोल नहीं होता। रातभर जागकर उसने हमें पाला है। जब दुनिया साथ छोड़ देती है, तब एक माँ का आँचल ही हमारा सबसे बड़ा सहारा बनता है।',
                    },
                    {
                      label: '🌟 Zindagi ki Sikh',
                      text: 'फैलती हुई धूप और ठंडी हवा हमें सिखाती है कि हर सुबह एक नई शुरुआत है। मुश्किलें चाहे जितनी बड़ी हों, लगातार कोशिश करने वाले की कभी हार नहीं होती।',
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setText(preset.text);
                        setError('');
                      }}
                      className="rounded-lg border border-[#262F47] bg-[#161C2C] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 hover:text-white transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Voice & Narrator Selection */}
              <div className="rounded-xl border border-[#20283D] bg-[#0D111C] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-violet-400" />
                    Voice & Narrator (Male / Realism)
                  </span>
                  <button
                    type="button"
                    onClick={handleTestVoice}
                    className="inline-flex items-center gap-1 rounded-md border border-[#262F47] bg-[#161C2C] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-violet-500/50 cursor-pointer"
                  >
                    {previewingVoice ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3 text-violet-300" />}
                    {previewingVoice ? 'Stop voice' : 'Test voice'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'male-deep', label: 'Deep Male Narrator' },
                      { id: 'male-host', label: 'Energetic Male Host' },
                      { id: 'female-warm', label: 'Warm Female' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVoiceGender(opt.id)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition cursor-pointer text-center ${
                        voiceGender === opt.id
                          ? 'border-violet-500 bg-violet-500/15 text-violet-100'
                          : 'border-[#222A3E] bg-[#141A27] text-slate-300 hover:border-[#303B57]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Optional Voiceover recording for MP4 download */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#192030]">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleMicRecord()}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        recordingMic
                          ? 'border-rose-400 bg-rose-600 text-white animate-pulse'
                          : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-950/50'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      {recordingMic ? `Recording... (${recSeconds}s)` : 'Record Mic Voiceover'}
                    </button>
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#262F47] bg-[#161C2C] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                    >
                      Upload MP3
                    </button>
                  </div>

                  {recordedAudioUrl && (
                    <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-950/30 px-2 py-1 text-[11px] text-emerald-200">
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="truncate max-w-[140px]">{recordedAudioLabel}</span>
                      <button
                        type="button"
                        onClick={() => setRecordedAudioUrl(null)}
                        className="text-emerald-400 hover:text-white ml-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Cartoon Character / Talking Avatar Selector */}
              <div className="rounded-xl border border-[#20283D] bg-[#0D111C] p-3.5 space-y-2">
                <span className="block text-xs font-semibold text-slate-200">
                  🤖 Cartoon Character / Talking Avatar (Optional)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCharacterId('none')}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition cursor-pointer text-center ${
                      selectedCharacterId === 'none'
                        ? 'border-violet-500 bg-violet-500/15 text-violet-100'
                        : 'border-[#222A3E] bg-[#141A27] text-slate-300 hover:border-[#303B57]'
                    }`}
                  >
                    None (Cinematic)
                  </button>
                  {BUILTIN_CHARACTERS.slice(0, 3).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCharacterId(c.id)}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition cursor-pointer text-center truncate ${
                        selectedCharacterId === c.id
                          ? 'border-violet-500 bg-violet-500/15 text-violet-100'
                          : 'border-[#222A3E] bg-[#141A27] text-slate-300 hover:border-[#303B57]'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Video Format & Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1D2436] pt-3.5">
                <div
                  className="grid grid-cols-3 gap-1 rounded-lg border border-[#20273A] bg-[#0B0E17] p-1"
                  role="group"
                  aria-label="Video format"
                >
                  {(
                    [
                      { id: '9:16', label: '9:16 Reels' },
                      { id: '16:9', label: '16:9 Video' },
                      { id: '1:1', label: '1:1 Square' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAspectRatio(opt.id)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                        aspectRatio === opt.id
                          ? 'bg-[#1D2438] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIncludeSubtitles((v) => !v)}
                    aria-pressed={includeSubtitles}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                      includeSubtitles
                        ? 'border-violet-500/45 bg-violet-500/15 text-violet-100'
                        : 'border-[#242D44] bg-[#0D1019] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Subtitles className="w-3.5 h-3.5" />
                    Subtitles
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncludeMusic((v) => !v)}
                    aria-pressed={includeMusic}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                      includeMusic
                        ? 'border-blue-500/45 bg-blue-500/15 text-blue-100'
                        : 'border-[#242D44] bg-[#0D1019] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5" />
                    Music
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCreateVideo()}
                className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-xl limko-gradient px-6 py-3.5 text-base font-semibold text-white transition cursor-pointer shadow-lg shadow-violet-600/20"
              >
                <Video className="w-5 h-5" />
                Create Advanced Video
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <p className="text-center text-xs leading-relaxed text-slate-500">
              100% Free · Script-matched background visuals, professional male voice preview, subtitles, and background music. Recorded voiceover or uploaded audio gets baked directly into the downloaded MP4 file.
            </p>
          </div>
        )}

        {/* STATE 2: CREATION PROGRESS */}
        {phase === 'creating' && (
          <div className="rounded-2xl border border-[#22293D] bg-[#111520] p-6 sm:p-8 space-y-6 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl limko-gradient text-white shrink-0">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-slate-100">Generating video...</h2>
                  <p className="truncate text-xs sm:text-sm text-slate-400">{stageText}</p>
                </div>
              </div>
              <span className="font-mono text-xl font-bold tabular-nums text-violet-200 shrink-0">
                {progress}%
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1A2133]">
              <div
                className="h-full limko-gradient transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>

            <ol className="space-y-2.5">
              {PIPELINE_STEPS.map((label, idx) => {
                const done = idx < activeStep;
                const current = idx === activeStep;
                return (
                  <li
                    key={label}
                    className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition ${
                      current
                        ? 'border-violet-500/40 bg-violet-500/10 text-slate-100'
                        : done
                        ? 'border-emerald-500/20 bg-emerald-950/15 text-emerald-200'
                        : 'border-[#1C2335] bg-[#0C1018] text-slate-500'
                    }`}
                  >
                    {done ? (
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : current ? (
                      <Loader2 className="w-4 h-4 animate-spin text-violet-300 shrink-0" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-slate-600 mx-1 shrink-0" />
                    )}
                    <span>{label}</span>
                  </li>
                );
              })}
            </ol>

            {fetchedThumbs.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  Matched background visuals ({fetchedThumbs.length})
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {fetchedThumbs.map((t, i) => (
                    <div
                      key={t.id}
                      className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-[#262F47] bg-black"
                    >
                      <img
                        src={t.src}
                        alt={`Scene ${i + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 text-[9px] text-slate-100">
                        {t.mediaType === 'video' ? (
                          <Film className="w-2.5 h-2.5 text-blue-300" />
                        ) : (
                          <ImageIcon className="w-2.5 h-2.5 text-violet-300" />
                        )}
                        {i + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#273049] bg-[#151A28] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#1D2438] hover:text-white transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
          </div>
        )}

        {/* STATE 3: READY VIDEO */}
        {phase === 'ready' && result && (
          <div className="rounded-2xl border border-[#22293D] bg-[#111520] p-4 sm:p-6 space-y-5 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Check className="w-4 h-4" />
                </span>
                <h2 className="text-base sm:text-lg font-semibold text-slate-100">Video ready to download</h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {formatDurationShort(result.duration)} · {result.aspectRatio} · {result.quality}
                {result.fileSize ? ` · ${formatBytes(result.fileSize)}` : ''}
              </span>
            </div>

            <div className="flex justify-center rounded-xl border border-[#1E2538] bg-[#07090F] p-2 sm:p-3">
              <video
                ref={videoRef}
                src={result.streamUrl}
                controls
                playsInline
                preload="metadata"
                onPause={() => {
                  if (readingAloud) {
                    stopSpeech();
                    setReadingAloud(false);
                  }
                }}
                onEnded={() => {
                  if (readingAloud) {
                    stopSpeech();
                    setReadingAloud(false);
                  }
                }}
                className={`w-full ${playerMaxWidth} ${dims.css} max-h-[60vh] rounded-lg bg-black object-contain`}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <a
                href={result.downloadUrl}
                download={result.filename}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl limko-gradient px-5 py-3 text-sm font-semibold text-white transition shadow-lg shadow-violet-600/20"
              >
                <Download className="w-4 h-4" />
                Download MP4 with Voice
              </a>
              <button
                type="button"
                onClick={handleResetToInput}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#28314A] bg-[#161B29] px-5 py-3 text-sm font-semibold text-slate-100 hover:border-violet-500/50 hover:bg-[#1D2438] transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create New Video
              </button>
            </div>

            <div className="border-t border-[#1D2436] pt-3 text-center text-xs text-slate-400">
              <span>
                {result.sceneCount} script scenes
                {result.hasVoiceover ? ' · Recorded voiceover embedded in MP4.' : ' · Subtitles & background music built in.'}
              </span>
            </div>
          </div>
        )}
      </main>

      <OfflineBanner />
    </div>
  );
}
