import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Home,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import type { ExportJobState, Project, ServerCapabilities, VideoQuality } from '../types';
import { formatBytes, formatDurationShort, totalProjectDuration } from '../lib/format';

interface ExportModalProps {
  open: boolean;
  project: Project;
  server: ServerCapabilities;
  exportState: ExportJobState;
  defaultEngine: 'auto' | 'server' | 'browser';
  onChangeQuality: (q: VideoQuality) => void;
  onStartExport: (engine: 'server' | 'browser') => void;
  onCancelExport: () => void;
  onGoHome: () => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  project,
  server,
  exportState,
  defaultEngine,
  onChangeQuality,
  onStartExport,
  onCancelExport,
  onGoHome,
  onClose,
}) => {
  const initialEngine: 'server' | 'browser' =
    defaultEngine === 'browser' ? 'browser' : server.ffmpeg ? 'server' : 'browser';
  const [engine, setEngine] = useState<'server' | 'browser'>(initialEngine);

  useEffect(() => {
    if (open) {
      setEngine(defaultEngine === 'browser' ? 'browser' : server.ffmpeg ? 'server' : 'browser');
    }
  }, [open, defaultEngine, server.ffmpeg]);

  if (!open) return null;

  const totalDur = totalProjectDuration(project);
  const missingMediaCount = project.scenes.filter((s) => s.mediaType === 'none').length;
  const recordedAudioCount = project.scenes.filter((s) => Boolean(s.audioUrl)).length;
  const hasNarrationText = project.scenes.some((s) => s.narration.trim().length > 0);
  const isBusy = exportState.active;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#262F47] bg-[#111520] p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Export Video</h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {project.title} · {project.aspectRatio} · {project.scenes.length} scenes · {formatDurationShort(totalDur)}
            </p>
          </div>
          {!isBusy && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:bg-[#1B2234] hover:text-slate-100 cursor-pointer"
              aria-label="Close export dialog"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Options (only when idle / error / cancelled) */}
        {(exportState.status === 'idle' || exportState.status === 'error' || exportState.status === 'cancelled') && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="exp-qual" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Resolution
                </label>
                <select
                  id="exp-qual"
                  value={project.quality}
                  onChange={(e) => onChangeQuality(e.target.value as VideoQuality)}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="480p">480p (Fastest)</option>
                  <option value="720p">720p HD (Recommended)</option>
                  <option value="1080p">1080p Full HD</option>
                </select>
              </div>
              <div>
                <label htmlFor="exp-engine" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Rendering engine
                </label>
                <select
                  id="exp-engine"
                  value={engine}
                  onChange={(e) => setEngine(e.target.value as 'server' | 'browser')}
                  className="w-full rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
                >
                  {server.ffmpeg && <option value="server">Native FFmpeg (Universal MP4)</option>}
                  <option value="browser">Browser Recorder (Local MP4/WebM)</option>
                </select>
              </div>
            </div>

            {missingMediaCount > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-950/20 p-3 text-xs text-amber-200">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {missingMediaCount} {missingMediaCount === 1 ? 'scene has' : 'scenes have'} no video or image clip assigned and will render with a dark background and subtitles.
                </span>
              </div>
            )}

            {hasNarrationText && recordedAudioCount < project.scenes.length && (
              <div className="flex items-start gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] p-3 text-xs text-slate-300">
                <Info className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-100 font-medium">
                    Voice tracks: {recordedAudioCount}/{project.scenes.length} scenes have recorded/uploaded audio.
                  </strong>{' '}
                  Browser SpeechSynthesis plays in live preview only; record or upload audio inside the Voice tab to include speech inside the exported file. Subtitles{project.music.url ? ' and background music' : ''} are included automatically.
                </span>
              </div>
            )}

            {exportState.status === 'error' && exportState.error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{exportState.error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#2A334D] bg-[#161B29] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onStartExport(engine)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg limko-gradient px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Film className="w-4 h-4" />
                Start Render
              </button>
            </div>
          </div>
        )}

        {/* Active Progress */}
        {isBusy && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between text-xs text-slate-200">
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                {exportState.stage}
              </span>
              <span className="font-mono tabular-nums text-slate-300">{exportState.progress}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1C2234]">
              <div
                className="h-full limko-gradient transition-[width] duration-300"
                style={{ width: `${Math.max(2, exportState.progress)}%` }}
              />
            </div>
            <p className="text-xs text-slate-400">
              {exportState.engine === 'server'
                ? 'Rendering real H.264 MP4 with FFmpeg. Please keep this tab open until finished.'
                : 'Recording in real time inside your browser. Keep this tab visible for smooth frames.'}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onCancelExport}
                className="rounded-lg border border-[#2A334D] bg-[#161B29] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] cursor-pointer"
              >
                Cancel Export
              </button>
            </div>
          </div>
        )}

        {/* Completed */}
        {exportState.status === 'done' && exportState.downloadUrl && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>{exportState.stage}</span>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#22293D] bg-[#090B11] max-h-72 flex items-center justify-center">
              <video
                src={exportState.downloadUrl}
                controls
                playsInline
                className="max-h-72 w-full object-contain"
              />
            </div>

            <p className="text-xs text-slate-400 tabular-nums">
              File: {exportState.downloadFilename} · {formatBytes(exportState.fileSize)} ·{' '}
              {formatDurationShort(exportState.duration ?? totalDur)}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E2538]">
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                Back to Home
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartExport(engine)}
                  className="min-h-[40px] rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Render Again
                </button>
                <a
                  href={exportState.downloadUrl}
                  download={exportState.downloadFilename || 'limko-video.mp4'}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Download {exportState.downloadFilename?.endsWith('.webm') ? 'Video' : 'MP4'}
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
