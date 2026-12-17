import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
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
import { BUILTIN_MUSIC } from './data/catalog';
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
import { loadUsedMediaUrls, recordUsedMediaUrls } from './lib/storage';
import { exportViaBrowser, exportViaServer } from './lib/exporter';
import { speakText, stopSpeech } from './lib/speech';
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
  engine: 'server' | 'browser';
}

const PIPELINE_STEPS = [
  'Split text into timed scenes',
  'Pick unique free photos & videos',
  'Add subtitles & background music',
  'Render MP4 video',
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
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [includeMusic, setIncludeMusic] = useState(true);

  const [progress, setProgress] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [stageText, setStageText] = useState('');
  const [fetchedThumbs, setFetchedThumbs] = useState<FetchedThumb[]>([]);
  const [error, setError] = useState('');

  const [result, setResult] = useState<ReadyVideo | null>(null);
  const [readingAloud, setReadingAloud] = useState(false);

  const [server, setServer] = useState<ServerCapabilities>({
    checked: false,
    available: false,
    ffmpeg: false,
    pexelsConfigured: false,
  });

  const abortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let mounted = true;
    void fetchServerCapabilities().then((caps) => {
      if (mounted) setServer(caps);
    });
    return () => {
      mounted = false;
      abortRef.current?.abort();
      stopSpeech();
    };
  }, []);

  // Revoke previous blob URL when replacing result or unmounting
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
  const supportsSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handleResetToInput = () => {
    if (phase === 'creating') return;
    stopSpeech();
    setReadingAloud(false);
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
      rate: 1,
      pitch: 1,
      onStart: () => setReadingAloud(true),
      onEnd: () => setReadingAloud(false),
      onError: () => setReadingAloud(false),
    });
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
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    setPhase('creating');
    setProgress(4);
    setActiveStep(0);
    setStageText('Splitting your text into timed scenes...');
    setFetchedThumbs([]);

    try {
      const caps = server.checked ? server : await fetchServerCapabilities();
      if (!server.checked) setServer(caps);
      if (signal.aborted) return;

      const { scenes, detectedLanguage, extraQueries, scriptSeed } = generateScenesFromScript(
        submitted,
        'auto',
        'balanced',
        DEFAULT_SETTINGS,
        ''
      );

      if (scenes.length === 0) {
        throw new Error('Could not split your text into scenes. Add a full stop (.) or line break and try again.');
      }

      setProgress(12);
      setActiveStep(1);
      setStageText(`Finding unique visuals for ${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}...`);

      const orientation = aspectToOrientation(aspectRatio);
      const globalUsed = new Set<string>(loadUsedMediaUrls().map(getMediaIdentity).filter(Boolean));
      const currentUsed = new Set<string>();
      const newlyPickedIds: string[] = [];
      const basePage = 1 + (scriptSeed % 3);

      const pickCandidate = (
        clips: StockClip[],
        preferType: 'video' | 'image',
        seed: number,
        allowGlobalReuse: boolean
      ): StockClip | undefined => {
        const shuffled = seededShuffle(clips, seed);
        const ordered = [
          ...shuffled.filter((c) => c.orientation === orientation),
          ...shuffled.filter((c) => c.orientation !== orientation),
        ];
        const isAvailable = (c: StockClip) => {
          const id = getMediaIdentity(c.videoUrl);
          if (!id || currentUsed.has(id)) return false;
          if (!allowGlobalReuse && globalUsed.has(id)) return false;
          return true;
        };
        return ordered.find((c) => c.mediaType === preferType && isAvailable(c)) || ordered.find(isAvailable);
      };

      for (let i = 0; i < scenes.length; i++) {
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        const sc: Scene = scenes[i];
        const preferType: 'video' | 'image' = i % 2 === 0 ? 'image' : 'video';

        setProgress(14 + Math.round((i / scenes.length) * 32));
        setStageText(`Picking unique ${preferType === 'video' ? 'video' : 'photo'} ${i + 1} of ${scenes.length}...`);

        const seed = (scriptSeed + i * 97) >>> 0;
        const sceneExtra = extraQueries[sc.id] ?? [];
        const emergencyFallback = FALLBACK_QUERIES[(scriptSeed + i * 11 + 5) % FALLBACK_QUERIES.length];
        const queryQueue = Array.from(new Set([sc.searchQuery, ...sceneExtra, emergencyFallback].filter(Boolean))).slice(0, 4);

        let match: StockClip | undefined;
        let fallbackPool: StockClip[] = [];

        for (let qIdx = 0; qIdx < queryQueue.length; qIdx++) {
          if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
          const q = queryQueue[qIdx];
          const page = qIdx === 0 ? basePage : 1 + ((scriptSeed + i + qIdx) % 4);
          let res = await searchFreeStockVideos({
            query: q,
            orientation,
            source: 'auto',
            mediaType: 'all',
            page,
            perPage: 14,
            serverAvailable: caps.available,
          });

          if (res.clips.length === 0 && page > 1) {
            res = await searchFreeStockVideos({
              query: q,
              orientation,
              source: 'auto',
              mediaType: 'all',
              page: 1,
              perPage: 14,
              serverAvailable: caps.available,
            });
          }

          if (res.clips.length > 0) {
            fallbackPool = [...fallbackPool, ...res.clips];
            match = pickCandidate(res.clips, preferType, seed + qIdx * 31, false);
            if (match) break;

            if (qIdx === 0) {
              const nextPage = (page % 5) + 1;
              const more = await searchFreeStockVideos({
                query: q,
                orientation,
                source: 'auto',
                mediaType: 'all',
                page: nextPage,
                perPage: 14,
                serverAvailable: caps.available,
              });
              if (more.clips.length > 0) {
                fallbackPool = [...fallbackPool, ...more.clips];
                match = pickCandidate(more.clips, preferType, seed + 17, false);
                if (match) break;
              }
            }
          }
        }

        if (!match && fallbackPool.length > 0) {
          match = pickCandidate(fallbackPool, preferType, seed + 53, true);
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
      }

      if (newlyPickedIds.length > 0) {
        recordUsedMediaUrls(newlyPickedIds);
      }

      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

      setProgress(48);
      setActiveStep(2);
      setStageText(
        includeMusic && includeSubtitles
          ? 'Adding subtitles and background music...'
          : includeSubtitles
          ? 'Adding synchronized subtitles...'
          : includeMusic
          ? 'Adding background music...'
          : 'Assembling your video...'
      );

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
      setStageText('Rendering your MP4 video...');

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

      // Clear the text prompt immediately after the video is created
      setText('');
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
      {/* Subtle ambient top aura */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[380px] bg-gradient-to-b from-violet-600/12 via-blue-600/6 to-transparent"
        aria-hidden="true"
      />

      {/* Minimal Header — Logo + Install App only */}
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

      {/* Single-Focus Main Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-8 sm:py-12">
        {/* STATE 1: DIRECT TEXT INPUT */}
        {phase === 'input' && (
          <div className="space-y-6">
            <div className="text-center space-y-2">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-50">
                Text to <span className="limko-gradient-text">Video</span>
              </h1>
              <p className="mx-auto max-w-lg text-sm sm:text-base text-slate-400">
                Apna Hindi ya English text likhein ya paste karein — direct MP4 video apne aap ban jayega.
              </p>
            </div>

            <div className="rounded-2xl border border-[#22293D] bg-[#111520] p-4 sm:p-5 space-y-4 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
              <div>
                <label htmlFor="t2v-input" className="sr-only">
                  Enter your text to convert into a video
                </label>
                <textarea
                  id="t2v-input"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError('');
                  }}
                  rows={7}
                  placeholder={`Yahan apna Hindi ya English text likhein ya paste karein...\n\nHar scene ke liye nayi line ya full stop (.) / poorn viram (।) use karein.`}
                  className="w-full resize-y rounded-xl border border-[#252E46] bg-[#0B0E17] p-4 text-[15px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
                />
                <div className="mt-2 flex items-center justify-between gap-2 px-0.5 text-xs text-slate-400">
                  <span className="tabular-nums">
                    {wordCount > 0
                      ? `${wordCount} ${wordCount === 1 ? 'word' : 'words'} · ${detectedLang === 'hi' ? 'Hindi' : 'English'}`
                      : 'Hindi & English supported'}
                  </span>
                  {text.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setText('');
                        setError('');
                      }}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Compact 1-row automatic options */}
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
                className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-xl limko-gradient px-6 py-3.5 text-base font-semibold text-white transition cursor-pointer"
              >
                <Video className="w-5 h-5" />
                Create Video
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <p className="text-center text-xs leading-relaxed text-slate-500">
              100% Free · Har video me alag free public photos aur videos (smooth zoom/pan animation ke saath), subtitles aur royalty-free music automatically add hote hain. Video bante hi text box clear ho jata hai.
            </p>
          </div>
        )}

        {/* STATE 2: AUTOMATIC CREATION PROGRESS */}
        {phase === 'creating' && (
          <div className="rounded-2xl border border-[#22293D] bg-[#111520] p-6 sm:p-8 space-y-6 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl limko-gradient text-white shrink-0">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-slate-100">Creating your video...</h2>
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
                  Selected visuals ({fetchedThumbs.length})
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

        {/* STATE 3: READY VIDEO PLAYER + DOWNLOAD */}
        {phase === 'ready' && result && (
          <div className="rounded-2xl border border-[#22293D] bg-[#111520] p-4 sm:p-6 space-y-5 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Check className="w-4 h-4" />
                </span>
                <h2 className="text-base sm:text-lg font-semibold text-slate-100">Your video is ready</h2>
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
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl limko-gradient px-5 py-3 text-sm font-semibold text-white transition"
              >
                <Download className="w-4 h-4" />
                Download {result.filename.endsWith('.webm') ? 'Video' : 'MP4'}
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

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1D2436] pt-3 text-xs text-slate-400">
              <span>
                {result.sceneCount} unique {result.sceneCount === 1 ? 'scene' : 'scenes'}
                {result.hasSubtitles && result.hasMusic
                  ? ' · Subtitles & music saved in file.'
                  : result.hasSubtitles
                  ? ' · Subtitles saved in file.'
                  : result.hasMusic
                  ? ' · Music saved in file.'
                  : '.'}
                {supportsSpeech ? ' Voice preview plays in browser only.' : ''}
              </span>
              {supportsSpeech && (
                <button
                  type="button"
                  onClick={handleToggleReadAloud}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                    readingAloud
                      ? 'border-violet-400 bg-violet-600 text-white'
                      : 'border-[#262F47] bg-[#151A28] text-slate-200 hover:border-violet-500/50'
                  }`}
                >
                  {readingAloud ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {readingAloud ? 'Stop voice' : 'Voice preview'}
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      <OfflineBanner />
    </div>
  );
}
