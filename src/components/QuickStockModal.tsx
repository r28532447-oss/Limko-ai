import React, { useEffect, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { AspectRatio, ServerCapabilities, StockClip } from '../types';
import { aspectToOrientation, searchFreeStockVideos } from '../lib/stockClient';
import { formatDurationShort } from '../lib/format';

interface QuickStockModalProps {
  open: boolean;
  initialQuery: string;
  aspectRatio: AspectRatio;
  server: ServerCapabilities;
  usedUrls: Set<string>;
  onSelect: (clip: StockClip) => void;
  onClose: () => void;
}

export const QuickStockModal: React.FC<QuickStockModalProps> = ({
  open,
  initialQuery,
  aspectRatio,
  server,
  usedUrls,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery || 'nature');
  const [loading, setLoading] = useState(false);
  const [clips, setClips] = useState<StockClip[]>([]);
  const [warning, setWarning] = useState('');

  const run = async (q: string) => {
    if (!q.trim()) return;
    setLoading(true);
    setWarning('');
    try {
      const res = await searchFreeStockVideos({
        query: q.trim(),
        orientation: aspectToOrientation(aspectRatio),
        source: 'auto',
        perPage: 12,
        serverAvailable: server.available,
      });
      setClips(res.clips);
      if (res.warnings.length) setWarning(res.warnings[0]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      const q = initialQuery?.trim() || 'nature';
      setQuery(q);
      void run(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuery]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl border border-[#262F47] bg-[#111520]">
        <div className="flex items-center justify-between gap-4 border-b border-[#1E2538] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Pick a free stock clip</h2>
            <p className="text-xs text-slate-400">Wikimedia Commons & NASA public-domain videos · No key required</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-[#1B2234] hover:text-slate-100 cursor-pointer"
            aria-label="Close stock picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(query);
          }}
          className="flex gap-2 border-b border-[#1E2538] px-5 py-3"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keyword (e.g. ocean, sunrise, city, forest)..."
              className="w-full rounded-lg border border-[#262F47] bg-[#161B29] py-2 pl-9 pr-3 text-sm text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg limko-gradient px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-5">
          {warning && <p className="mb-3 text-xs text-amber-300">{warning}</p>}
          {loading ? (
            <div className="flex items-center justify-center py-16 text-sm text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
              Searching free stock clips…
            </div>
          ) : clips.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              No clips found. Try a broader English word like “earth”, “clouds”, “ocean”, or “mountain”.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              {clips.map((clip) => {
                const src = server.available ? clip.proxyUrl : clip.videoUrl;
                const alreadyUsed = usedUrls.has(clip.videoUrl) || usedUrls.has(clip.proxyUrl);
                return (
                  <div
                    key={clip.id}
                    className="flex flex-col overflow-hidden rounded-xl border border-[#22293D] bg-[#0D1018]"
                  >
                    <div className="aspect-video bg-black">
                      <video
                        src={src}
                        poster={clip.thumbnail || undefined}
                        muted
                        playsInline
                        preload="metadata"
                        onMouseEnter={(e) => void e.currentTarget.play().catch(() => undefined)}
                        onMouseLeave={(e) => {
                          e.currentTarget.pause();
                          e.currentTarget.currentTime = 0;
                        }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-3 space-y-2">
                      <p className="truncate text-xs font-medium text-slate-100" title={clip.title}>
                        {clip.title}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums truncate">
                        {clip.source} · {formatDurationShort(clip.duration)}
                        {alreadyUsed ? ' · Used in project' : ''}
                      </p>
                      <button
                        type="button"
                        onClick={() => onSelect(clip)}
                        className="w-full rounded-lg border border-[#2A334D] bg-[#161B29] py-1.5 text-xs font-medium text-slate-100 hover:border-violet-500/60 hover:bg-[#1E2538] cursor-pointer"
                      >
                        Select Clip
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
