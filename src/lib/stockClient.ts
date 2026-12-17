import type { StockClip } from '../types';

export type StockSourceFilter = 'auto' | 'openverse' | 'wikimedia' | 'wikipedia' | 'nasa' | 'archive' | 'pexels';
export type StockMediaFilter = 'all' | 'video' | 'image';

export interface StockSearchResponse {
  query: string;
  page?: number;
  clips: StockClip[];
  sourcesUsed: string[];
  warnings: string[];
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function getOrientation(w: number, h: number): 'portrait' | 'landscape' | 'square' {
  if (!w || !h) return 'landscape';
  const r = w / h;
  if (r > 1.15) return 'landscape';
  if (r < 0.85) return 'portrait';
  return 'square';
}

export function getMediaIdentity(url?: string): string {
  if (!url) return '';
  let raw = url.trim();
  if (raw.startsWith('/api/stock/proxy?')) {
    const q = new URLSearchParams(raw.slice('/api/stock/proxy?'.length));
    raw = q.get('url') || raw;
  }
  return raw.split('?')[0].split('#')[0].toLowerCase();
}

// Direct browser-only fallback when hosted on a free static host without /api backend
async function searchOpenverseDirect(query: string, orientation: string, limitCount: number, page: number): Promise<StockClip[]> {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', query);
  url.searchParams.set('page', String(page));
  url.searchParams.set('page_size', String(Math.min(limitCount + 4, 20)));
  url.searchParams.set('mature', 'false');
  url.searchParams.set('category', 'photograph');
  url.searchParams.set('extension', 'jpg');
  url.searchParams.set('size', 'medium,large');
  url.searchParams.set('license_type', 'modification');
  if (orientation === 'landscape') url.searchParams.set('aspect_ratio', 'wide');
  else if (orientation === 'portrait') url.searchParams.set('aspect_ratio', 'tall');
  else if (orientation === 'square') url.searchParams.set('aspect_ratio', 'square');

  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Openverse HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      url?: string;
      thumbnail?: string;
      foreign_landing_url?: string;
      creator?: string;
      license?: string;
      width?: number;
      height?: number;
    }>;
  };
  const clips: StockClip[] = [];
  for (const r of data.results ?? []) {
    if (!r.id) continue;
    const thumb = (r.thumbnail || `https://api.openverse.org/v1/images/${r.id}/thumb/`).replace(/^http:/, 'https:');
    const src = `${thumb}${thumb.includes('?') ? '&' : '?'}full_size=true`;
    const w = r.width || 1024;
    const h = r.height || 683;
    const lic = (r.license || 'cc').toUpperCase();
    clips.push({
      id: `ov-${r.id}`,
      title: stripHtml(r.title || query).slice(0, 90) || query,
      mediaType: 'image',
      thumbnail: thumb,
      videoUrl: src,
      proxyUrl: src,
      duration: 0,
      width: w,
      height: h,
      orientation: getOrientation(w, h),
      source: 'Openverse',
      author: stripHtml(r.creator || 'Openverse Creator').slice(0, 60),
      license: lic.startsWith('CC') || lic === 'PDM' ? lic : `CC ${lic}`,
      pageUrl: r.foreign_landing_url || `https://openverse.org/image/${r.id}`,
    });
    if (clips.length >= limitCount) break;
  }
  return clips;
}

async function searchWikimediaDirect(query: string, limitCount: number, page: number): Promise<StockClip[]> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('origin', '*');
  url.searchParams.set('format', 'json');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', `${query} filetype:video`);
  url.searchParams.set('gsrlimit', String(Math.min(limitCount * 2, 20)));
  if (page > 1) url.searchParams.set('gsroffset', String((page - 1) * 10));
  url.searchParams.set('prop', 'videoinfo');
  url.searchParams.set('viprop', 'url|size|mime|extmetadata|derivatives');
  url.searchParams.set('viurlwidth', '640');

  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);
  const data = (await res.json()) as {
    error?: { code?: string };
    query?: {
      pages?: Record<string, {
        pageid: number;
        title: string;
        videoinfo?: Array<{
          url?: string;
          thumburl?: string;
          descriptionurl?: string;
          width?: number;
          height?: number;
          duration?: number;
          mime?: string;
          derivatives?: Array<{ src?: string; type?: string; width?: number; height?: number }>;
          extmetadata?: { Artist?: { value?: string }; LicenseShortName?: { value?: string } };
        }>;
      }>;
    };
  };
  if (data.error) throw new Error(data.error.code || 'Wikimedia busy');

  const clips: StockClip[] = [];
  for (const p of Object.values(data.query?.pages ?? {})) {
    const info = p.videoinfo?.[0];
    if (!info) continue;
    const deriv = info.derivatives ?? [];
    const pick =
      deriv.find((d) => d.src && d.type?.includes('mp4') && (d.height ?? 0) <= 1080) ||
      deriv.find((d) => d.src && d.type?.includes('webm') && (d.height ?? 0) >= 360 && (d.height ?? 0) <= 720) ||
      deriv.find((d) => d.src && (d.type?.includes('webm') || d.type?.includes('mp4')));
    let rawSrc = pick?.src || (info.mime === 'video/mp4' || info.mime === 'video/webm' ? info.url || '' : '');
    if (!rawSrc) continue;
    if (rawSrc.startsWith('//')) rawSrc = `https:${rawSrc}`;
    const w = pick?.width || info.width || 1280;
    const h = pick?.height || info.height || 720;
    const dur = Math.round(info.duration || 8);
    if (dur > 600) continue;
    const thumb = info.thumburl ? (info.thumburl.startsWith('//') ? `https:${info.thumburl}` : info.thumburl) : '';
    clips.push({
      id: `wm-${p.pageid}`,
      title: p.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 90),
      mediaType: 'video',
      thumbnail: thumb,
      videoUrl: rawSrc,
      proxyUrl: rawSrc,
      duration: dur,
      width: w,
      height: h,
      orientation: getOrientation(w, h),
      source: 'Wikimedia Commons',
      author: stripHtml(info.extmetadata?.Artist?.value || 'Wikimedia Contributor').slice(0, 60),
      license: stripHtml(info.extmetadata?.LicenseShortName?.value || 'Free Media License').slice(0, 40),
      pageUrl: info.descriptionurl || 'https://commons.wikimedia.org',
    });
    if (clips.length >= limitCount) break;
  }
  return clips;
}

export async function searchFreeStockVideos(params: {
  query: string;
  orientation?: 'all' | 'portrait' | 'landscape' | 'square';
  source?: StockSourceFilter;
  mediaType?: StockMediaFilter;
  page?: number;
  perPage?: number;
  serverAvailable?: boolean;
}): Promise<StockSearchResponse> {
  const {
    query,
    orientation = 'all',
    source = 'auto',
    mediaType = 'all',
    page = 1,
    perPage = 12,
    serverAvailable = true,
  } = params;
  const q = query.trim();
  if (!q) return { query: '', clips: [], sourcesUsed: [], warnings: [] };

  if (serverAvailable) {
    try {
      const url = new URL('/api/stock/search', window.location.origin);
      url.searchParams.set('q', q);
      url.searchParams.set('orientation', orientation);
      url.searchParams.set('source', source);
      url.searchParams.set('media_type', mediaType);
      url.searchParams.set('page', String(page));
      url.searchParams.set('per_page', String(perPage));
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(14_000) });
      if (res.ok) {
        return (await res.json()) as StockSearchResponse;
      }
    } catch {
      // fall through to direct browser query
    }
  }

  const clips: StockClip[] = [];
  const sourcesUsed: string[] = [];
  await Promise.all([
    mediaType !== 'video'
      ? searchOpenverseDirect(q, orientation, perPage, page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Openverse');
            clips.push(...list);
          })
          .catch(() => undefined)
      : Promise.resolve(),
    mediaType !== 'image'
      ? searchWikimediaDirect(q, perPage, page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Wikimedia Commons');
            clips.push(...list);
          })
          .catch(() => undefined)
      : Promise.resolve(),
  ]);

  return {
    query: q,
    page,
    clips: clips.slice(0, perPage),
    sourcesUsed,
    warnings:
      clips.length > 0
        ? []
        : ['Could not reach free stock libraries right now. You can upload your own video or image clips directly.'],
  };
}

export function aspectToOrientation(ratio: '9:16' | '16:9' | '1:1'): 'portrait' | 'landscape' | 'square' {
  if (ratio === '9:16') return 'portrait';
  if (ratio === '1:1') return 'square';
  return 'landscape';
}
