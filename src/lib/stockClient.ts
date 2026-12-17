import type { StockClip } from '../types';

export interface StockSearchResponse {
  query: string;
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

// Direct browser-only fallback when hosted on a free static host without /api backend
async function searchWikimediaDirect(query: string, limitCount: number): Promise<StockClip[]> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('origin', '*');
  url.searchParams.set('format', 'json');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', `${query} filetype:video`);
  url.searchParams.set('gsrlimit', String(Math.min(limitCount * 2, 20)));
  url.searchParams.set('prop', 'videoinfo');
  url.searchParams.set('viprop', 'url|size|mime|extmetadata|derivatives');
  url.searchParams.set('viurlwidth', '640');

  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);
  const data = (await res.json()) as {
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

  const clips: StockClip[] = [];
  for (const page of Object.values(data.query?.pages ?? {})) {
    const info = page.videoinfo?.[0];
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
      id: `wm-${page.pageid}`,
      title: page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 90),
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
  source?: 'auto' | 'wikimedia' | 'nasa' | 'pexels';
  perPage?: number;
  serverAvailable?: boolean;
}): Promise<StockSearchResponse> {
  const { query, orientation = 'all', source = 'auto', perPage = 12, serverAvailable = true } = params;
  const q = query.trim();
  if (!q) return { query: '', clips: [], sourcesUsed: [], warnings: [] };

  if (serverAvailable) {
    try {
      const url = new URL('/api/stock/search', window.location.origin);
      url.searchParams.set('q', q);
      url.searchParams.set('orientation', orientation);
      url.searchParams.set('source', source);
      url.searchParams.set('per_page', String(perPage));
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
      if (res.ok) {
        return (await res.json()) as StockSearchResponse;
      }
    } catch {
      // fall through to direct Wikimedia query
    }
  }

  try {
    const clips = await searchWikimediaDirect(q, perPage);
    return {
      query: q,
      clips,
      sourcesUsed: clips.length ? ['Wikimedia Commons'] : [],
      warnings: [],
    };
  } catch {
    return {
      query: q,
      clips: [],
      sourcesUsed: [],
      warnings: ['Could not reach free stock video libraries. You can upload your own video or image clips directly.'],
    };
  }
}

export function aspectToOrientation(ratio: '9:16' | '16:9' | '1:1'): 'portrait' | 'landscape' | 'square' {
  if (ratio === '9:16') return 'portrait';
  if (ratio === '1:1') return 'square';
  return 'landscape';
}
