import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Film,
  Loader2,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import type { Project, ServerCapabilities, StockClip } from '../types';
import { searchFreeStockVideos } from '../lib/stockClient';
import { formatDurationShort } from '../lib/format';
import { probeVideoDuration, saveBlob } from '../lib/storage';

interface StockVideoViewProps {
  server: ServerCapabilities;
  activeProject: Project | null;
  onAssignClip: (sceneId: string, clip: StockClip) => void;
  onUploadClipToScene: (sceneId: string, url: string, title: string, mediaType: 'video' | 'image', duration?: number) => void;
  onNotify: (msg: string) => void;
}

const QUICK_TOPICS = ['earth', 'ocean waves', 'clouds sky', 'mountains', 'space rocket', 'city skyline', 'forest', 'sunrise', 'rain', 'stars'];

export const StockVideoView: React.FC<StockVideoViewProps> = ({
  server,
  activeProject,
  onAssignClip,
  onUploadClipToScene,
  onNotify,
}) => {
  const uploadRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('earth');
  const [orientation, setOrientation] = useState<'all' | 'portrait' | 'landscape' | 'square'>('all');
  const [source, setSource] = useState<'auto' | 'wikimedia' | 'nasa' | 'pexels'>('auto');
  const [loading, setLoading] = useState(false);
  const [clips, setClips] = useState<StockClip[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [searched, setSearched] = useState(false);
  const [targetSceneId, setTargetSceneId] = useState(activeProject?.scenes[0]?.id || '');

  useEffect(() => {
    if (activeProject && !activeProject.scenes.some((s) => s.id === targetSceneId)) {
      setTargetSceneId(activeProject.scenes[0]?.id || '');
    }
  }, [activeProject, targetSceneId]);

  const runSearch = async (q = query) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setWarnings([]);
    try {
      const res = await searchFreeStockVideos({
        query: trimmed,
        orientation,
        source,
        perPage: 12,
        serverAvailable: server.available,
      });
      setClips(res.clips);
      setWarnings(res.warnings);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (server.checked && !searched) {
      void runSearch('earth');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.checked]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      onNotify('Please select an MP4, WebM, MOV video or PNG/JPG/WebP image.');
      return;
    }
    const idbUrl = await saveBlob(file);
    const dur = isVideo ? await probeVideoDuration(file) : undefined;
    const sid = targetSceneId || activeProject?.scenes[0]?.id || '';
    onUploadClipToScene(sid, idbUrl, file.name.replace(/\.[^.]+$/, ''), isVideo ? 'video' : 'image', dur || undefined);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Free Stock Videos</h1>
          <p className="mt-1 text-sm text-slate-400">
            Search real public-domain and Creative Commons videos from Wikimedia Commons and NASA — no API key or account needed.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={uploadRef}
            type="file"
            accept="video/*,image/*"
            onChange={(e) => void handleUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#2A334D] bg-[#161B29] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2538] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Own Clip
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="rounded-xl border border-[#22293D] bg-[#111520] p-4 sm:p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="flex flex-col gap-3 md:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search videos (e.g. ocean waves, sunrise, rocket, forest, city)..."
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as typeof orientation)}
              className="rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
              aria-label="Orientation"
            >
              <option value="all">Any orientation</option>
              <option value="landscape">Landscape (16:9)</option>
              <option value="portrait">Portrait (9:16)</option>
              <option value="square">Square (1:1)</option>
            </select>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as typeof source)}
              className="rounded-lg border border-[#262F47] bg-[#161B29] px-3 py-2 text-xs text-slate-100"
              aria-label="Source library"
            >
              <option value="auto">All free libraries</option>
              <option value="wikimedia">Wikimedia Commons</option>
              <option value="nasa">NASA Public Domain</option>
              {server.pexelsConfigured && <option value="pexels">Pexels</option>}
            </select>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Search
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setQuery(topic);
                  void runSearch(topic);
                }}
                className="rounded-md border border-[#242C42] bg-[#151A28] px-2.5 py-1 text-xs text-slate-300 hover:border-violet-500/40 hover:text-white transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                {topic}
              </button>
            ))}
          </div>

          {activeProject && activeProject.scenes.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Assign to:</span>
              <select
                value={targetSceneId}
                onChange={(e) => setTargetSceneId(e.target.value)}
                className="rounded-lg border border-[#262F47] bg-[#161B29] px-2.5 py-1.5 text-xs text-slate-100 max-w-[200px]"
              >
                {activeProject.scenes.map((sc, i) => (
                  <option key={sc.id} value={sc.id}>
                    Scene {i + 1}: {sc.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/20 p-3.5 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{warnings.join(' ')}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-xl border border-[#22293D] bg-[#111520]">
              <div className="aspect-video animate-pulse bg-[#181E2F]" />
              <div className="p-4 space-y-2">
                <div className="h-4 w-3/4 animate-pulse rounded bg-[#181E2F]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[#181E2F]" />
              </div>
            </div>
          ))}
        </div>
      ) : clips.length === 0 && searched ? (
        <div className="rounded-xl border border-[#22293D] bg-[#111520] p-10 text-center space-y-3">
          <Film className="mx-auto w-7 h-7 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">No clips found for “{query}”</p>
          <p className="text-xs text-slate-400">
            Try a broader English keyword (like “earth”, “clouds”, “ocean”, “city”) or upload your own video clip.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clips.map((clip) => {
            const src = server.available ? clip.proxyUrl : clip.videoUrl;
            return (
              <div
                key={clip.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#22293D] bg-[#111520]"
              >
                <div className="aspect-video bg-[#090B11]">
                  <video
                    src={src}
                    poster={clip.thumbnail || undefined}
                    controls
                    muted
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-100" title={clip.title}>
                      {clip.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 tabular-nums truncate">
                      {clip.source} · {formatDurationShort(clip.duration)} · {clip.width}×{clip.height}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      {clip.author} · {clip.license}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onAssignClip(targetSceneId || activeProject?.scenes[0]?.id || '', clip)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg limko-gradient px-3 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {activeProject?.scenes.length ? 'Use in Scene' : 'Create Project with Clip'}
                    </button>
                    <a
                      href={clip.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-[#262F47] bg-[#161B29] p-2 text-slate-400 hover:text-slate-100"
                      aria-label={`View license for ${clip.title}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
