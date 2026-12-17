import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  FileText,
  Film,
  Loader2,
  Music,
  Play,
  Square,
  Subtitles,
  Upload,
} from 'lucide-react';
import type { AspectRatio, MusicTrack, Project, ScriptLanguage, ServerCapabilities, StudioSettings } from '../types';
import { SAMPLE_SCRIPTS } from '../data/catalog';
import { detectLanguage, generateScenesFromScript, type PacingMode } from '../lib/scriptEngine';
import { aspectToOrientation, searchFreeStockVideos } from '../lib/stockClient';
import { createEmptyProject } from '../lib/format';
import { speakText, stopSpeech, type BrowserVoiceInfo } from '../lib/speech';

interface ScriptToVideoViewProps {
  settings: StudioSettings;
  voices: BrowserVoiceInfo[];
  musicLibrary: MusicTrack[];
  server: ServerCapabilities;
  onCreateGeneratedProject: (project: Project) => void;
  onError: (msg: string) => void;
}

export const ScriptToVideoView: React.FC<ScriptToVideoViewProps> = ({
  settings,
  voices,
  musicLibrary,
  server,
  onCreateGeneratedProject,
  onError,
}) => {
  const [title, setTitle] = useState('');
  const [script, setScript] = useState(SAMPLE_SCRIPTS[0].text);
  const [language, setLanguage] = useState<ScriptLanguage>(settings.defaultLanguage);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(settings.defaultAspectRatio);
  const [pacing, setPacing] = useState<PacingMode>('balanced');
  const [voiceName, setVoiceName] = useState(settings.defaultVoiceName);
  const [autoFetchStock, setAutoFetchStock] = useState(true);
  const [enableSubtitles, setEnableSubtitles] = useState(true);
  const [selectedMusicId, setSelectedMusicId] = useState<string>(musicLibrary[0]?.id || '');

  const [generating, setGenerating] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [localError, setLocalError] = useState('');

  const detectedLang = language === 'auto' ? detectLanguage(script) : language;
  const wordCount = script.trim() ? script.trim().split(/\s+/).length : 0;

  const filteredVoices = voices.filter((v) =>
    detectedLang === 'hi' ? v.isHindi || v.lang.toLowerCase() === 'en-in' : v.isEnglish
  );
  const voiceOptions = filteredVoices.length > 0 ? filteredVoices : voices;

  const handlePreviewVoice = () => {
    if (previewingVoice) {
      stopSpeech();
      setPreviewingVoice(false);
      return;
    }
    const sample =
      detectedLang === 'hi'
        ? 'नमस्ते, लिम्को एआई में आपका स्वागत है। यह आपकी आवाज़ का प्रीव्यू है।'
        : 'Hello, welcome to LIMKO AI. This is a preview of your selected voice.';
    speakText({
      text: sample,
      language: detectedLang,
      voiceName,
      rate: settings.defaultVoiceRate,
      pitch: settings.defaultVoicePitch,
      onStart: () => setPreviewingVoice(true),
      onEnd: () => setPreviewingVoice(false),
      onError: (msg) => {
        setPreviewingVoice(false);
        onError(msg);
      },
    });
  };

  const handleGenerate = async () => {
    setLocalError('');
    if (!script.trim() || wordCount < 4) {
      setLocalError('Please paste a script with at least a few words.');
      return;
    }
    stopSpeech();
    setPreviewingVoice(false);
    setGenerating(true);
    setProgressPct(8);
    setProgressText('Analyzing script and dividing into scenes...');

    try {
      const { scenes, detectedLanguage, fallbackQueries } = generateScenesFromScript(
        script,
        language,
        pacing,
        settings,
        voiceName
      );

      if (scenes.length === 0) {
        throw new Error('Could not split the script into scenes. Please add sentences or line breaks.');
      }

      const orientation = aspectToOrientation(aspectRatio);
      const usedClipUrls = new Set<string>();
      const warnings: string[] = [];

      if (autoFetchStock) {
        for (let i = 0; i < scenes.length; i++) {
          const sc = scenes[i];
          setProgressPct(15 + Math.round(((i + 0.5) / scenes.length) * 78));
          setProgressText(`Finding free stock clip ${i + 1} of ${scenes.length} (“${sc.searchQuery}”)...`);

          const res = await searchFreeStockVideos({
            query: sc.searchQuery,
            orientation,
            source: 'auto',
            perPage: 10,
            serverAvailable: server.available,
          });

          let match = res.clips.find((c) => !usedClipUrls.has(c.videoUrl));

          // Try fallback query so every scene receives a unique clip
          if (!match && fallbackQueries[sc.id] && fallbackQueries[sc.id] !== sc.searchQuery) {
            const fbRes = await searchFreeStockVideos({
              query: fallbackQueries[sc.id],
              orientation,
              source: 'auto',
              perPage: 10,
              serverAvailable: server.available,
            });
            match = fbRes.clips.find((c) => !usedClipUrls.has(c.videoUrl));
          }

          if (match) {
            usedClipUrls.add(match.videoUrl);
            sc.mediaType = 'video';
            sc.mediaUrl = server.available ? match.proxyUrl : match.videoUrl;
            sc.mediaThumb = match.thumbnail;
            sc.mediaTitle = match.title;
            sc.mediaSource = match.source;
            sc.mediaAttribution = `${match.author} · ${match.license}`;
          } else if (res.warnings.length > 0 && warnings.length === 0) {
            warnings.push(res.warnings[0]);
          }
        }
      }

      setProgressPct(96);
      setProgressText('Building video timeline...');

      const defaultTitle =
        title.trim() ||
        script
          .trim()
          .split(/\s+/)
          .slice(0, 5)
          .join(' ')
          .replace(/[.!?।]+$/, '')
          .slice(0, 50) ||
        'Untitled Video';

      const project = createEmptyProject(defaultTitle, settings, false);
      project.language = detectedLanguage;
      project.aspectRatio = aspectRatio;
      project.script = script.trim();
      project.scenes = scenes;
      project.subtitles = {
        ...settings.defaultSubtitles,
        enabled: enableSubtitles,
      };
      const bgm = musicLibrary.find((m) => m.id === selectedMusicId);
      if (bgm) {
        project.music = {
          trackId: bgm.id,
          title: bgm.title,
          url: bgm.url,
          volume: 0.22,
          fadeIn: 1,
          fadeOut: 1.5,
        };
      }

      setProgressPct(100);
      if (warnings.length > 0) {
        onError(`${warnings[0]} You can upload or replace any scene clip inside the editor.`);
      }
      onCreateGeneratedProject(project);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to create scenes.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Script to Video</h1>
        <p className="mt-1 text-sm text-slate-400">
          Paste a Hindi or English script to split it into timed scenes, generate visual descriptions, fetch unique free stock clips, add subtitles, and open the timeline editor.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Script Input */}
        <div className="lg:col-span-7 space-y-5 rounded-xl border border-[#22293D] bg-[#111520] p-5 sm:p-6">
          <div>
            <label htmlFor="s2v-title" className="block text-xs font-medium text-slate-300 mb-1.5">
              Project title (optional)
            </label>
            <input
              id="s2v-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Morning Habits or Our Living Planet"
              maxLength={80}
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="s2v-script" className="text-xs font-medium text-slate-300">
                Your script (Hindi or English)
              </label>
              <span className="text-xs text-slate-400 tabular-nums">
                {wordCount} words · {detectedLang === 'hi' ? 'Hindi detected' : 'English detected'}
              </span>
            </div>
            <textarea
              id="s2v-script"
              value={script}
              onChange={(e) => setScript(e.target.value)}
              rows={9}
              placeholder="Paste your script here. Put each idea on a new line or separate with periods (.) or Hindi purna viram (।)."
              className="w-full resize-y rounded-lg border border-[#262F47] bg-[#161B29] p-3.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs text-slate-400">Load a sample script:</p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_SCRIPTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setScript(sample.text);
                    setLanguage(sample.language);
                    setTitle(sample.label.split('—')[1]?.trim() || '');
                  }}
                  className="rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-violet-500/50 hover:text-slate-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {localError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          {generating ? (
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                  {progressText}
                </span>
                <span className="font-mono tabular-nums text-slate-400">{progressPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#1C2234]">
                <div
                  className="h-full limko-gradient transition-[width] duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg limko-gradient px-5 py-3 text-sm font-semibold text-white transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              Generate Video Timeline
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right: Video Options */}
        <div className="lg:col-span-5 space-y-5 rounded-xl border border-[#22293D] bg-[#111520] p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-slate-100">Video settings</h2>

          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">Video format</span>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#0D1018] p-1 border border-[#20273A]">
              {(
                [
                  { id: '9:16', label: '9:16 Reels' },
                  { id: '16:9', label: '16:9 YouTube' },
                  { id: '1:1', label: '1:1 Square' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAspectRatio(opt.id)}
                  className={`rounded-md py-2 text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                    aspectRatio === opt.id
                      ? 'bg-[#1D2438] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="s2v-lang" className="block text-xs font-medium text-slate-300 mb-1.5">
                Language
              </label>
              <select
                id="s2v-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as ScriptLanguage)}
                className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
              >
                <option value="auto">Auto-detect</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>
            <div>
              <label htmlFor="s2v-pacing" className="block text-xs font-medium text-slate-300 mb-1.5">
                Scene pacing
              </label>
              <select
                id="s2v-pacing"
                value={pacing}
                onChange={(e) => setPacing(e.target.value as PacingMode)}
                className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
              >
                <option value="punchy">Short & punchy</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Longer scenes</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="s2v-voice" className="block text-xs font-medium text-slate-300 mb-1.5">
              Preview voice (Browser SpeechSynthesis)
            </label>
            <div className="flex gap-2">
              <select
                id="s2v-voice"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
              >
                <option value="">Auto-select device voice</option>
                {voiceOptions.map((v) => (
                  <option key={v.voiceURI} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handlePreviewVoice}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={previewingVoice ? 'Stop preview' : 'Preview voice'}
              >
                {previewingVoice ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {previewingVoice ? 'Stop' : 'Test'}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="s2v-bgm" className="block text-xs font-medium text-slate-300 mb-1.5">
              Background music (royalty-free)
            </label>
            <select
              id="s2v-bgm"
              value={selectedMusicId}
              onChange={(e) => setSelectedMusicId(e.target.value)}
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
            >
              <option value="">No background music</option>
              {musicLibrary.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} — {t.category}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3 border-t border-[#1F2638] pt-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoFetchStock}
                onChange={(e) => setAutoFetchStock(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#333F5E] bg-[#161B29] accent-violet-600"
              />
              <span className="text-xs leading-relaxed text-slate-300">
                <span className="font-medium text-slate-100 flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5 text-blue-300" />
                  Auto-find unique free stock clips
                </span>
                Matches each scene using Wikimedia Commons & NASA public-domain libraries (different clip per scene).
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSubtitles}
                onChange={(e) => setEnableSubtitles(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#333F5E] bg-[#161B29] accent-violet-600"
              />
              <span className="text-xs leading-relaxed text-slate-300">
                <span className="font-medium text-slate-100 flex items-center gap-1.5">
                  <Subtitles className="w-3.5 h-3.5 text-violet-300" />
                  Automatic synchronized subtitles
                </span>
                Burns readable Hindi and English captions into your preview and exported MP4.
              </span>
            </label>
          </div>

          <p className="border-t border-[#1F2638] pt-4 text-xs leading-relaxed text-slate-400">
            <Upload className="inline w-3.5 h-3.5 mr-1 -mt-0.5 text-slate-400" />
            Prefer your own clips or voiceover? You can replace every scene clip and record or upload MP3/WAV narration right inside the Video Editor.
            <Music className="inline w-3.5 h-3.5 ml-1.5 mr-1 -mt-0.5 text-slate-400" />
            All tracks are CC0 royalty-free.
          </p>
        </div>
      </div>
    </div>
  );
};
