import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { Readable } from 'node:stream';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const BASE_TMP = path.join(os.tmpdir(), 'limko-ai-studio');
const MEDIA_DIR = path.join(BASE_TMP, 'media');
const JOBS_DIR = path.join(BASE_TMP, 'jobs');
const STATIC_ASSETS_DIR = path.resolve(ROOT_DIR, 'src', 'assets', 'images');
const PUBLIC_MUSIC_DIR = path.resolve(ROOT_DIR, 'public', 'music');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(JOBS_DIR, { recursive: true });

const ID_RE = /^[a-f0-9-]{8,64}$/i;
const ALLOWED_EXTS = new Set([
  '.mp4', '.webm', '.mov', '.m4v', '.ogv', '.mkv',
  '.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac', '.opus',
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
]);

const ALLOWED_STOCK_HOSTS = new Set([
  'api.openverse.org',
  'live.staticflickr.com',
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'en.wikipedia.org',
  'images-assets.nasa.gov',
  'images-api.nasa.gov',
  'archive.org',
  'videos.pexels.com',
  'images.pexels.com',
  'api.pexels.com',
]);

const ALLOWED_STOCK_HOST_PATTERNS = [
  /^farm[1-9]\.staticflickr\.com$/,
  /^[a-z0-9-]+\.us\.archive\.org$/,
];

const MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.ogv': 'video/ogg',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.opus': 'audio/opus',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function isInside(baseDir: string, targetPath: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

function isSafeStockUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    if (!ALLOWED_STOCK_HOSTS.has(host) && !ALLOWED_STOCK_HOST_PATTERNS.some((re) => re.test(host))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const MAX_REMOTE_MEDIA_BYTES = 150 * 1024 * 1024;

async function fetchSafeStockUrl(
  initialUrl: URL,
  opts: { headers?: Record<string, string>; signal?: AbortSignal; maxRedirects?: number } = {}
): Promise<globalThis.Response> {
  let current = initialUrl;
  const maxRedirects = opts.maxRedirects ?? 4;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(current, {
      headers: opts.headers,
      signal: opts.signal,
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc || hop === maxRedirects) {
        throw new Error('Too many or invalid upstream redirects.');
      }
      const next = isSafeStockUrl(new URL(loc, current).toString());
      if (!next) {
        throw new Error('Upstream redirect target is not allowed.');
      }
      current = next;
      continue;
    }
    return res;
  }
  throw new Error('Too many upstream redirects.');
}

function safeExt(filename: string, mimetype?: string): string {
  const raw = path.extname(filename || '').toLowerCase();
  if (ALLOWED_EXTS.has(raw)) return raw;
  if (mimetype) {
    for (const [ext, mime] of Object.entries(MIME_MAP)) {
      if (mimetype.toLowerCase().startsWith(mime)) return ext;
    }
  }
  return '.bin';
}

function runProcess(
  cmd: string,
  args: string[],
  opts?: {
    onProgress?: (outTimeSec: number) => void;
    onSpawn?: (proc: ChildProcess) => void;
    timeoutMs?: number;
  }
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    opts?.onSpawn?.(proc);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
    }, opts?.timeoutMs ?? 240_000);

    proc.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout += text;
      if (opts?.onProgress) {
        const lines = text.split(/\r?\n/);
        for (const line of lines) {
          if (line.startsWith('out_time_us=')) {
            const us = Number(line.slice('out_time_us='.length));
            if (Number.isFinite(us) && us >= 0) {
              opts.onProgress(us / 1_000_000);
            }
          }
        }
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 24_000) {
        stderr = stderr.slice(-24_000);
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`${cmd} timed out after rendering limit.`));
      } else if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const tail = stderr.trim().split(/\r?\n/).slice(-6).join(' | ');
        reject(new Error(tail || `${cmd} exited with code ${code}`));
      }
    });
  });
}

async function checkFfmpeg(): Promise<boolean> {
  try {
    await runProcess('ffmpeg', ['-version'], { timeoutMs: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function probeDuration(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await runProcess(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeoutMs: 15_000 }
    );
    const val = parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

async function findMediaFileById(id: string): Promise<string | null> {
  if (!ID_RE.test(id)) return null;
  const files = await fsp.readdir(MEDIA_DIR);
  const match = files.find((f) => f === id || f.startsWith(`${id}.`));
  if (!match) return null;
  const full = path.resolve(MEDIA_DIR, match);
  return isInside(MEDIA_DIR, full) ? full : null;
}

function streamFileWithRange(req: Request, res: Response, filePath: string, downloadName?: string): void {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (downloadName) {
    const clean = downloadName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'limko-video.mp4';
    res.setHeader('Content-Disposition', `attachment; filename="${clean}"`);
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', end - start + 1);
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.setHeader('Content-Length', stat.size);
    fs.createReadStream(filePath).pipe(res);
  }
}

// Cleanup old temp files periodically
async function cleanupOldFiles(): Promise<void> {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const dir of [MEDIA_DIR, JOBS_DIR]) {
    try {
      const entries = await fsp.readdir(dir);
      for (const entry of entries) {
        const full = path.join(dir, entry);
        const st = await fsp.stat(full).catch(() => null);
        if (st && st.mtimeMs < cutoff) {
          await fsp.rm(full, { recursive: true, force: true }).catch(() => undefined);
        }
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

setInterval(() => {
  void cleanupOldFiles();
}, 30 * 60 * 1000).unref();

// --- Free Stock Video & Photo Search ---
interface StockClip {
  id: string;
  title: string;
  mediaType: 'video' | 'image';
  thumbnail: string;
  videoUrl: string;
  proxyUrl: string;
  duration: number;
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape' | 'square';
  source: 'Openverse' | 'Wikimedia Commons' | 'Wikipedia' | 'NASA' | 'Internet Archive' | 'Pexels';
  author: string;
  license: string;
  pageUrl: string;
  relevance?: number;
}

interface RankedClip extends StockClip {
  _tags?: string[];
  _subSource?: string;
  _rawTitle?: string;
}

const DIRECT_IMAGE_HOSTS = new Set([
  'live.staticflickr.com',
  'upload.wikimedia.org',
  'images-assets.nasa.gov',
  'images.pexels.com',
]);

// Only trigger NASA imagery for genuinely outer-space / astronomy subjects (never sunrise, ocean, earth, sky, etc.)
function isSpaceOrScienceQuery(query: string): boolean {
  return /\b(outer space|astronaut|astronauts|spaceship|spacecraft|space station|nasa|rocket launch|galaxy|galaxies|nebula|cosmos|black hole|milky way|solar system|exoplanet|asteroid|comet|lunar|moon landing|mars rover|jupiter|saturn|supernova|satellite orbit|universe|eclipse)\b/i.test(query);
}

const QUERY_STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'onto', 'of', 'in', 'on', 'at', 'to', 'by', 'a', 'an', 'or', 'as', 'is', 'are',
]);

const JUNK_MEDIA_RE = /\b(logo|icon|favicon|diagram|flowchart|chart|graph|map of|flag of|coat of arms|emblem|seal of|screenshot|screen shot|book cover|album cover|movie poster|poster|flyer|brochure|receipt|invoice|postage stamp|stamp|memorial plaque|plaque|gravestone|tombstone|headstone|cemetery|obituary|manuscript|certificate|diploma|newspaper|clipart|clip art|vector|infographic|meme|qr code|barcode|watermark|locator map|svg|signature|autograph|disambiguation|wikimedia commons|dall[·\s-]?e|midjourney|stable diffusion|ai generated|illustration|engraving|etching|woodcut|lithograph|caricature|cartoon|comic strip|aesop|ticket|coupon|billboard|price tag|catalogue|catalog|front page)\b/i;

const NOISY_CONTEXT_RE = /\b(band|concert|festival|fringe|gig|live at|live on stage|album|tracklist|lyrics|singer|musician|blues|orchestra|dj set|menu|bistro|statue|fu dog|foo dog|figurine|plush|toy|lego|minecraft|roblox|cosplay|tattoo|t-shirt|for sale|ebay|etsy|auction)\b/i;

const CAMERA_FILE_RE = /^(img|dsc|dscn|dscf|pxl|mvimg|vid|mov|photo|image|pict|dcim)[_\-\s]?\d{3,}/i;

const ARCHIVAL_SUBSOURCES = new Set([
  'smithsonian', 'europeana', 'nypl', 'clevelandmuseum', 'met', 'brooklynmuseum', 'artinstitute', 'museumsvictoria', 'rijksmuseum', 'wellcome', 'geographorguk',
]);

const HISTORY_QUERY_RE = /\b(history|historic|historical|ancient|museum|painting|art|sculpture|statue|vintage|antique|war|king|queen|medieval|heritage)\b/i;

function stemWord(w: string): string {
  if (w.length > 5 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith('es') && /(ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scoreClipRelevance(clip: RankedClip, query: string, orientation: string): number {
  const qClean = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const qTokens = qClean.split(' ').filter((w) => w.length >= 2 && !QUERY_STOP.has(w));
  if (qTokens.length === 0) return 0;

  const rawTitle = (clip._rawTitle ?? clip.title ?? '').toLowerCase();
  const tagsArr = (clip._tags ?? []).map((t) => t.toLowerCase());
  const tagsText = tagsArr.join(' ');
  const combined = `${rawTitle} ${tagsText}`;

  if (JUNK_MEDIA_RE.test(rawTitle)) return -200;

  let score = 0;

  // Exact full phrase in title or tags
  if (qTokens.length >= 2) {
    const phrase = qTokens.join(' ');
    if (rawTitle.includes(phrase)) score += 130;
    else if (tagsText.includes(phrase)) score += 70;
  } else if (rawTitle.trim() === qTokens[0]) {
    score += 110;
  }

  // Per-token matching (first token carries highest weight as primary subject)
  let matchedCount = 0;
  let titleMatchedCount = 0;
  let subjectMatched = false;

  qTokens.forEach((tok, idx) => {
    const st = stemWord(tok);
    const re = new RegExp(`\\b${escapeRe(st)}[a-z]{0,3}\\b`, 'i');
    const inTitle = re.test(rawTitle);
    const inTags = !inTitle && re.test(tagsText);
    if (inTitle) {
      score += idx === 0 ? 75 : 55;
      matchedCount++;
      titleMatchedCount++;
      if (idx === 0) subjectMatched = true;
    } else if (inTags) {
      score += idx === 0 ? 40 : 28;
      matchedCount++;
      if (idx === 0) subjectMatched = true;
    } else if (combined.includes(tok) && tok.length >= 4) {
      score += idx === 0 ? 18 : 12;
      matchedCount++;
      if (idx === 0) subjectMatched = true;
    }
  });

  // Zero-match clip gets dropped behind any relevant clip
  if (matchedCount === 0) return -80;

  // Coverage bonus (all words matched = strong on-topic match)
  const ratio = matchedCount / qTokens.length;
  if (ratio === 1 && qTokens.length >= 2) score += 65;
  else if (ratio >= 0.5 && qTokens.length >= 3) score += 20;

  // Penalize missing the primary subject noun when query has 2+ words (e.g. "buffalo" for "lion savanna")
  if (qTokens.length >= 2 && !subjectMatched) {
    score -= 55;
  }

  // Wikipedia exact/disambiguation/list-of sanity & curated lead-photo bonus
  const rawTitleNorm = rawTitle.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const phrase = qTokens.join(' ');
  const isExactTitle = rawTitleNorm === phrase;
  if (isExactTitle) {
    score += 55;
  }

  if (clip.source === 'Wikipedia') {
    if (/^list of\b/i.test(rawTitleNorm) || /\((film|song|album|band|novel|tv series|video game|company|episode|surname|musician|singer|restaurant|casino)\)/i.test(rawTitle)) {
      score -= 100;
    } else if (titleMatchedCount > 0 && subjectMatched) {
      // Curated Wikipedia lead photos are consistently iconic and accurate for landmarks, animals, foods & places
      score += isExactTitle ? 28 : 16;
    }
  }

  // Penalize rambling Flickr diary captions, quotes, hashtags, bands/statues/toys unless asked for
  const titleWords = rawTitleNorm.split(' ').filter(Boolean);
  if (titleMatchedCount > 0 && !CAMERA_FILE_RE.test(rawTitle.trim())) {
    if (titleWords.length <= qTokens.length + 2) score += 25;
    else if (titleWords.length >= 15) score -= 55;
    else if (titleWords.length >= 10) score -= 35;
    else if (titleWords.length >= 7) score -= 12;
  }
  if (/[#"'‘’“”]/.test(rawTitle)) {
    score -= 22;
  }
  const noisyMatch = NOISY_CONTEXT_RE.exec(rawTitle);
  if (noisyMatch && !qClean.includes(noisyMatch[1].toLowerCase())) {
    score -= 95;
  }
  if (/\b1[5-8]\d{2}\b/.test(rawTitle) && !HISTORY_QUERY_RE.test(qClean)) {
    score -= 60;
  }

  // Source quality nudges
  if (clip._subSource) {
    if (ARCHIVAL_SUBSOURCES.has(clip._subSource) && !HISTORY_QUERY_RE.test(qClean)) {
      score -= 35;
    } else if (['stocksnap', 'rawpixel', 'wordpress', 'pexels', 'unsplash', 'flickr'].includes(clip._subSource)) {
      score += 12;
    }
  }

  // Camera filename without descriptive title (still allowed if tags matched strongly)
  if (CAMERA_FILE_RE.test(rawTitle.trim()) && titleMatchedCount === 0) {
    score -= 12;
  }

  // Real videos only get a small bonus when they genuinely match in the title
  if (clip.mediaType === 'video') {
    if (titleMatchedCount > 0 && subjectMatched) score += 12;
    else score -= 45;
  }

  // Tiny resolution & orientation nudges (never override relevance)
  if (Math.min(clip.width, clip.height) >= 600) score += 6;
  if (orientation !== 'all' && clip.orientation === orientation) score += 6;

  return score;
}

function getOrientation(w: number, h: number): 'portrait' | 'landscape' | 'square' {
  if (!w || !h) return 'landscape';
  const ratio = w / h;
  if (ratio > 1.15) return 'landscape';
  if (ratio < 0.85) return 'portrait';
  return 'square';
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

async function searchWikimedia(query: string, limitCount: number, page = 1): Promise<StockClip[]> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('format', 'json');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', `${query} filetype:video`);
  url.searchParams.set('gsrlimit', String(Math.min(limitCount * 2, 20)));
  if (page > 1) {
    url.searchParams.set('gsroffset', String((page - 1) * Math.min(limitCount, 10)));
  }
  url.searchParams.set('prop', 'videoinfo');
  url.searchParams.set('viprop', 'url|size|mime|extmetadata|derivatives');
  url.searchParams.set('viurlwidth', '640');

  const res = await fetch(url, {
    headers: { 'User-Agent': 'LIMKOAIStudio/1.0 (free-browser-video-maker)' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);
  const data = (await res.json()) as {
    error?: { code?: string; info?: string };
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
          extmetadata?: {
            Artist?: { value?: string };
            LicenseShortName?: { value?: string };
          };
        }>;
      }>;
    };
  };

  if (data.error) {
    throw new Error(data.error.info || data.error.code || 'Wikimedia search unavailable');
  }
  const pages = Object.values(data.query?.pages ?? {});
  const clips: StockClip[] = [];
  for (const pageItem of pages) {
    const info = pageItem.videoinfo?.[0];
    if (!info) continue;
    const derivatives = info.derivatives ?? [];
    // Prefer a browser-friendly MP4 or medium-res WebM (480p–720p) for fast playback & export
    const preferred =
      derivatives.find((d) => d.src && d.type?.includes('mp4') && (d.height ?? 0) >= 360 && (d.height ?? 0) <= 1080) ||
      derivatives.find((d) => d.src && d.type?.includes('webm') && (d.height ?? 0) >= 480 && (d.height ?? 0) <= 720) ||
      derivatives.find((d) => d.src && d.type?.includes('webm') && (d.height ?? 0) >= 240 && (d.height ?? 0) <= 1080) ||
      derivatives.find((d) => d.src && (d.type?.includes('webm') || d.type?.includes('mp4')));

    let rawSrc = preferred?.src || '';
    if (!rawSrc && info.url && (info.mime === 'video/mp4' || info.mime === 'video/webm')) {
      rawSrc = info.url;
    }
    if (!rawSrc) continue;
    if (rawSrc.startsWith('//')) rawSrc = `https:${rawSrc}`;
    if (!isSafeStockUrl(rawSrc)) continue;

    const w = preferred?.width || info.width || 1280;
    const h = preferred?.height || info.height || 720;
    const dur = Math.round(info.duration || 0);
    if (dur > 600) continue; // skip huge feature-length files
    const thumb = info.thumburl ? (info.thumburl.startsWith('//') ? `https:${info.thumburl}` : info.thumburl) : '';
    const cleanTitle = pageItem.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 90);
    const author = stripHtml(info.extmetadata?.Artist?.value || 'Wikimedia Contributor').slice(0, 60);
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value || 'Free Media License').slice(0, 40);

    clips.push({
      id: `wm-${pageItem.pageid}`,
      title: cleanTitle,
      mediaType: 'video',
      thumbnail: thumb,
      videoUrl: rawSrc,
      proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(rawSrc)}`,
      duration: dur || 8,
      width: w,
      height: h,
      orientation: getOrientation(w, h),
      source: 'Wikimedia Commons',
      author,
      license,
      pageUrl: info.descriptionurl || 'https://commons.wikimedia.org',
    });
    if (clips.length >= limitCount) break;
  }
  return clips;
}

async function searchNasa(query: string, limitCount: number, page = 1): Promise<StockClip[]> {
  const url = new URL('https://images-api.nasa.gov/search');
  url.searchParams.set('q', query);
  url.searchParams.set('media_type', 'video');
  url.searchParams.set('page', String(page));
  url.searchParams.set('page_size', String(Math.min(limitCount, 8)));

  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`NASA HTTP ${res.status}`);
  const data = (await res.json()) as {
    collection?: {
      items?: Array<{
        href?: string;
        data?: Array<{ nasa_id?: string; title?: string; center?: string }>;
        links?: Array<{ href?: string; rel?: string }>;
      }>;
    };
  };

  const items = (data.collection?.items ?? []).slice(0, Math.min(limitCount, 6));
  const clips: StockClip[] = [];

  await Promise.all(
    items.map(async (item) => {
      const meta = item.data?.[0];
      if (!meta?.nasa_id || !item.href) return;
      const manifestUrl = isSafeStockUrl(item.href.replace(/^http:/, 'https:'));
      if (!manifestUrl) return;
      try {
        const mRes = await fetch(manifestUrl, { signal: AbortSignal.timeout(5000) });
        if (!mRes.ok) return;
        const files = (await mRes.json()) as string[];
        const mp4 =
          files.find((f) => /~medium\.mp4$/i.test(f)) ||
          files.find((f) => /~mobile\.mp4$/i.test(f)) ||
          files.find((f) => /~small\.mp4$/i.test(f)) ||
          files.find((f) => /\.mp4$/i.test(f));
        if (!mp4) return;
        const safeVideo = mp4.replace(/^http:/, 'https:');
        if (!isSafeStockUrl(safeVideo)) return;
        const thumb = item.links?.find((l) => l.rel === 'preview')?.href?.replace(/^http:/, 'https:') || '';
        clips.push({
          id: `nasa-${meta.nasa_id}`,
          title: (meta.title || meta.nasa_id).slice(0, 90),
          mediaType: 'video',
          thumbnail: thumb,
          videoUrl: safeVideo,
          proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(safeVideo)}`,
          duration: 10,
          width: 1280,
          height: 720,
          orientation: 'landscape',
          source: 'NASA',
          author: meta.center || 'NASA',
          license: 'Public Domain',
          pageUrl: `https://images.nasa.gov/details/${encodeURIComponent(meta.nasa_id)}`,
        });
      } catch {
        // skip individual failing manifest
      }
    })
  );

  return clips;
}

async function searchNasaImages(query: string, limitCount: number, page = 1): Promise<StockClip[]> {
  const url = new URL('https://images-api.nasa.gov/search');
  url.searchParams.set('q', query);
  url.searchParams.set('media_type', 'image');
  url.searchParams.set('page', String(page));
  url.searchParams.set('page_size', String(Math.min(limitCount, 10)));

  const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
  if (!res.ok) throw new Error(`NASA image HTTP ${res.status}`);
  const data = (await res.json()) as {
    collection?: {
      items?: Array<{
        data?: Array<{ nasa_id?: string; title?: string; center?: string }>;
        links?: Array<{ href?: string; rel?: string; render?: string }>;
      }>;
    };
  };

  const clips: StockClip[] = [];
  for (const item of data.collection?.items ?? []) {
    const meta = item.data?.[0];
    if (!meta?.nasa_id) continue;
    const preview = item.links?.find((l) => l.rel === 'preview' && l.href)?.href?.replace(/^http:/, 'https:');
    if (!preview || !isSafeStockUrl(preview)) continue;
    const highRes = preview.replace(/~thumb\.jpg$/i, '~medium.jpg');
    const chosen = isSafeStockUrl(highRes) ? highRes : preview;
    clips.push({
      id: `nasa-img-${meta.nasa_id}`,
      title: (meta.title || meta.nasa_id).slice(0, 90),
      mediaType: 'image',
      thumbnail: preview,
      videoUrl: chosen,
      proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(chosen)}`,
      duration: 0,
      width: 1280,
      height: 853,
      orientation: 'landscape',
      source: 'NASA',
      author: meta.center || 'NASA',
      license: 'Public Domain',
      pageUrl: `https://images.nasa.gov/details/${encodeURIComponent(meta.nasa_id)}`,
    });
    if (clips.length >= limitCount) break;
  }
  return clips;
}

async function searchOpenverseImages(
  query: string,
  _orientation: string,
  limitCount: number,
  page = 1,
  strictMode = true
): Promise<RankedClip[]> {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', query);
  url.searchParams.set('page', String(Math.max(1, Math.min(20, page))));
  url.searchParams.set('page_size', '20');
  url.searchParams.set('mature', 'false');
  // Always keep category=photograph so diagrams/clipart/scans don't pollute videos.
  // Never filter by aspect_ratio here — it drops ~85% of top matches for 9:16, and FFmpeg center-crops cleanly.
  url.searchParams.set('category', 'photograph');
  if (strictMode) {
    url.searchParams.set('license_type', 'modification');
  }

  const res = await fetch(url, {
    headers: { 'User-Agent': 'LIMKOAIStudio/1.0 (free-browser-video-maker)' },
    signal: AbortSignal.timeout(8000),
  });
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
      source?: string;
      width?: number;
      height?: number;
      tags?: Array<{ name?: string }>;
    }>;
  };

  const clips: RankedClip[] = [];
  for (const r of data.results ?? []) {
    if (!r.id) continue;
    const w = r.width || 0;
    const h = r.height || 0;
    if (w > 0 && h > 0) {
      if (w < 400 || h < 280) continue;
      const ar = w / h;
      if (ar > 3.2 || ar < 0.32) continue;
    }

    const rawUrl = (r.url || '').replace(/^http:/, 'https:');
    const thumbRaw = (r.thumbnail || `https://api.openverse.org/v1/images/${r.id}/thumb/`).replace(/^http:/, 'https:');

    let chosenUrl = '';
    const parsedDirect = isSafeStockUrl(rawUrl);
    if (
      parsedDirect &&
      (DIRECT_IMAGE_HOSTS.has(parsedDirect.hostname.toLowerCase()) ||
        /^farm[1-9]\.staticflickr\.com$/.test(parsedDirect.hostname.toLowerCase()))
    ) {
      chosenUrl = parsedDirect.toString();
    } else if (isSafeStockUrl(thumbRaw)) {
      chosenUrl = `${thumbRaw}${thumbRaw.includes('?') ? '&' : '?'}full_size=true`;
    }
    if (!chosenUrl) continue;

    const rawTitle = stripHtml(r.title || '').replace(/[_]+/g, ' ').trim();
    const cleanTitle = rawTitle.slice(0, 90) || query;
    const tags = (r.tags ?? []).map((t) => stripHtml(t.name || '').toLowerCase()).filter(Boolean);
    const lic = (r.license || 'cc').toUpperCase();
    const fw = w || 1024;
    const fh = h || 683;
    clips.push({
      id: `ov-${r.id}`,
      title: cleanTitle,
      mediaType: 'image',
      thumbnail: `/api/stock/proxy?url=${encodeURIComponent(thumbRaw)}`,
      videoUrl: chosenUrl,
      proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(chosenUrl)}`,
      duration: 0,
      width: fw,
      height: fh,
      orientation: getOrientation(fw, fh),
      source: 'Openverse',
      author: stripHtml(r.creator || 'Openverse Creator').slice(0, 60),
      license: lic.startsWith('CC') || lic === 'PDM' ? lic : `CC ${lic}`,
      pageUrl: r.foreign_landing_url || `https://openverse.org/image/${r.id}`,
      _tags: tags,
      _subSource: (r.source || '').toLowerCase(),
      _rawTitle: rawTitle,
    });
  }

  if (clips.length < 6 && strictMode) {
    const extra = await searchOpenverseImages(query, _orientation, limitCount, page, false);
    const seen = new Set(clips.map((c) => c.id));
    for (const c of extra) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        clips.push(c);
      }
    }
  }
  return clips.slice(0, Math.max(limitCount, 20));
}

async function searchWikipediaImages(query: string, limitCount: number, page = 1): Promise<RankedClip[]> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('format', 'json');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', query);
  url.searchParams.set('gsrlimit', String(Math.min(limitCount * 2, 16)));
  if (page > 1) {
    url.searchParams.set('gsroffset', String((page - 1) * 8));
  }
  url.searchParams.set('prop', 'pageimages|description');
  url.searchParams.set('pithumbsize', '1280');

  const res = await fetch(url, {
    headers: { 'User-Agent': 'LIMKOAIStudio/1.0 (free-browser-video-maker)' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  const data = (await res.json()) as {
    error?: { code?: string };
    query?: {
      pages?: Record<string, {
        pageid: number;
        index?: number;
        title: string;
        description?: string;
        thumbnail?: { source?: string; width?: number; height?: number };
      }>;
    };
  };
  if (data.error) throw new Error(data.error.code || 'Wikipedia search error');

  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const clips: RankedClip[] = [];
  for (const p of pages) {
    const src = p.thumbnail?.source?.split('?')[0] || '';
    const w = p.thumbnail?.width || 0;
    const h = p.thumbnail?.height || 0;
    if (!src || w < 480 || h < 280) continue;
    const ar = w / h;
    if (ar > 3.2 || ar < 0.32) continue;
    if (/\.svg(\.png)?$/i.test(src) || /flag_of|coat_of_arms|logo|icon|map\.|_map_|seal_of|emblem|locator/i.test(src)) continue;
    if (!isSafeStockUrl(src)) continue;
    clips.push({
      id: `wp-${p.pageid}`,
      title: p.title.slice(0, 90),
      mediaType: 'image',
      thumbnail: `/api/stock/proxy?url=${encodeURIComponent(src)}`,
      videoUrl: src,
      proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(src)}`,
      duration: 0,
      width: w,
      height: h,
      orientation: getOrientation(w, h),
      source: 'Wikipedia',
      author: 'Wikimedia Commons',
      license: 'Free Media License',
      pageUrl: `https://en.wikipedia.org/?curid=${p.pageid}`,
      _tags: p.description ? [p.description.toLowerCase()] : [],
      _rawTitle: p.title,
    });
    if (clips.length >= limitCount) break;
  }
  return clips;
}

async function searchInternetArchiveVideos(query: string, limitCount: number, page = 1): Promise<RankedClip[]> {
  const cleanQ = query.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = cleanQ.split(' ').filter((w) => w.length >= 2);
  if (words.length === 0) return [];
  // Require title match and stick strictly to stock_footage (not opensource_movies, which has random unrelated films)
  const titleClause = words.map((w) => `title:${w}`).join(' AND ');
  const url = new URL('https://archive.org/advancedsearch.php');
  url.searchParams.set(
    'q',
    `(${titleClause}) AND mediatype:movies AND collection:stock_footage AND format:MPEG4`
  );
  url.searchParams.append('fl[]', 'identifier,title,creator,subject');
  url.searchParams.set('rows', String(Math.min(limitCount + 2, 5)));
  url.searchParams.set('page', String(Math.max(1, Math.min(8, page))));
  url.searchParams.set('output', 'json');

  const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
  if (!res.ok) throw new Error(`Internet Archive HTTP ${res.status}`);
  const data = (await res.json()) as {
    response?: {
      docs?: Array<{ identifier?: string; title?: string; creator?: string | string[]; subject?: string | string[] }>;
    };
  };

  const docs = (data.response?.docs ?? []).slice(0, Math.min(limitCount, 4));
  const clips: RankedClip[] = [];

  await Promise.all(
    docs.map(async (doc) => {
      const id = doc.identifier;
      if (!id || !/^[a-zA-Z0-9._-]+$/.test(id)) return;
      try {
        const mRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
          signal: AbortSignal.timeout(4500),
        });
        if (!mRes.ok) return;
        const mData = (await mRes.json()) as {
          result?: Array<{ name?: string; size?: string; length?: string; width?: string; height?: string }>;
        };
        const files = mData.result ?? [];
        const mp4 =
          files.find((f) => f.name && /\.ia\.mp4$/i.test(f.name) && Number(f.size) > 80_000 && Number(f.size) < 25 * 1024 * 1024) ||
          files.find((f) => f.name && /\.mp4$/i.test(f.name) && Number(f.size) > 80_000 && Number(f.size) < 25 * 1024 * 1024);
        if (!mp4?.name) return;
        const encodedPath = mp4.name.split('/').map((seg) => encodeURIComponent(seg)).join('/');
        const rawUrl = `https://archive.org/download/${encodeURIComponent(id)}/${encodedPath}`;
        if (!isSafeStockUrl(rawUrl)) return;
        const dur = Math.round(Number(mp4.length) || 10);
        if (dur > 300) return;
        const w = Number(mp4.width) || 1280;
        const h = Number(mp4.height) || 720;
        const creatorStr = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
        const subjects = Array.isArray(doc.subject) ? doc.subject : doc.subject ? [doc.subject] : [];
        const rawTitle = stripHtml(String(doc.title || id));
        clips.push({
          id: `ia-${id}`,
          title: rawTitle.slice(0, 90),
          mediaType: 'video',
          thumbnail: `https://archive.org/services/img/${encodeURIComponent(id)}`,
          videoUrl: rawUrl,
          proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(rawUrl)}`,
          duration: dur || 10,
          width: w,
          height: h,
          orientation: getOrientation(w, h),
          source: 'Internet Archive',
          author: stripHtml(creatorStr || 'Internet Archive').slice(0, 60),
          license: 'Public Domain / CC',
          pageUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
          _tags: subjects.map((s) => stripHtml(String(s)).toLowerCase()),
          _rawTitle: rawTitle,
        });
      } catch {
        // skip individual failing item
      }
    })
  );

  return clips;
}

async function searchPexels(query: string, orientation: string, limitCount: number, page = 1): Promise<StockClip[]> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) return [];
  const url = new URL('https://api.pexels.com/videos/search');
  url.searchParams.set('query', query);
  url.searchParams.set('page', String(page));
  url.searchParams.set('per_page', String(Math.min(limitCount, 15)));
  if (orientation === 'portrait' || orientation === 'landscape' || orientation === 'square') {
    url.searchParams.set('orientation', orientation);
  }
  const res = await fetch(url, {
    headers: { Authorization: apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Pexels HTTP ${res.status}`);
  const data = (await res.json()) as {
    videos?: Array<{
      id: number;
      url?: string;
      image?: string;
      duration?: number;
      width?: number;
      height?: number;
      user?: { name?: string };
      video_files?: Array<{ link?: string; file_type?: string; quality?: string; width?: number; height?: number }>;
    }>;
  };
  const clips: StockClip[] = [];
  for (const v of data.videos ?? []) {
    const files = v.video_files ?? [];
    const pick =
      files.find((f) => f.file_type === 'video/mp4' && f.quality === 'hd' && (f.height ?? 0) <= 1080) ||
      files.find((f) => f.file_type === 'video/mp4' && f.quality === 'sd') ||
      files.find((f) => f.file_type === 'video/mp4');
    if (!pick?.link || !isSafeStockUrl(pick.link)) continue;
    const w = pick.width || v.width || 1280;
    const h = pick.height || v.height || 720;
    clips.push({
      id: `px-${v.id}`,
      title: `${query} clip ${v.id}`,
      mediaType: 'video',
      thumbnail: v.image || '',
      videoUrl: pick.link,
      proxyUrl: `/api/stock/proxy?url=${encodeURIComponent(pick.link)}`,
      duration: v.duration || 8,
      width: w,
      height: h,
      orientation: getOrientation(w, h),
      source: 'Pexels',
      author: v.user?.name || 'Pexels Creator',
      license: 'Pexels Free License',
      pageUrl: v.url || 'https://www.pexels.com',
    });
  }
  return clips;
}

// --- Export Job Engine ---
interface ExportSceneInput {
  id: string;
  title: string;
  duration: number;
  mediaUrl?: string;
  mediaType: 'video' | 'image' | 'none';
  motion?: 'none' | 'zoom-in' | 'zoom-out' | 'pan-right' | 'pan-left';
  transition?: 'none' | 'fade' | 'slideleft' | 'wipeleft' | 'circleopen';
  audioUrl?: string;
  subtitleText?: string;
  characterImageUrl?: string;
  characterPosition?: 'left' | 'right' | 'center';
  characterScale?: number;
  characterAnimation?: 'none' | 'float' | 'talk' | 'slide';
}

interface ExportSubtitleStyle {
  enabled: boolean;
  fontSize: number;
  textColor: string;
  bgColor: string;
  bgOpacity: number;
  position: 'bottom' | 'center' | 'top';
  bold: boolean;
}

interface ExportRequestBody {
  title: string;
  aspectRatio: '9:16' | '16:9' | '1:1';
  quality: '480p' | '720p' | '1080p';
  scenes: ExportSceneInput[];
  subtitles: ExportSubtitleStyle;
  music?: {
    url?: string;
    volume?: number;
    fadeIn?: number;
    fadeOut?: number;
  };
}

interface ExportJob {
  id: string;
  title: string;
  status: 'queued' | 'processing' | 'done' | 'error' | 'cancelled';
  progress: number;
  stage: string;
  error?: string;
  outputPath?: string;
  fileSize?: number;
  duration?: number;
  activeProc?: ChildProcess;
  cancelled?: boolean;
  createdAt: number;
}

const jobs = new Map<string, ExportJob>();

function getDimensions(aspectRatio: string, quality: string): { width: number; height: number; crf: string } {
  const crf = quality === '1080p' ? '21' : quality === '720p' ? '23' : '26';
  const base = quality === '1080p' ? 1080 : quality === '720p' ? 720 : 480;
  if (aspectRatio === '9:16') {
    const h = Math.round((base * 16) / 9 / 2) * 2;
    return { width: base, height: h, crf };
  }
  if (aspectRatio === '1:1') {
    return { width: base, height: base, crf };
  }
  const w = Math.round((base * 16) / 9 / 2) * 2;
  return { width: w, height: base, crf };
}

function hexToAssColor(hex: string, alpha = 1): string {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, 'F').slice(0, 6);
  const r = full.slice(0, 2);
  const g = full.slice(2, 4);
  const b = full.slice(4, 6);
  const aByte = Math.max(0, Math.min(255, Math.round((1 - alpha) * 255)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `&H${aByte}${b}${g}${r}`.toUpperCase();
}

function formatAssTime(sec: number): string {
  const totalCs = Math.max(0, Math.round(sec * 100));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function buildAssSubtitle(
  text: string,
  duration: number,
  width: number,
  height: number,
  style: ExportSubtitleStyle
): string {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const fontName = hasDevanagari ? 'Noto Sans Devanagari' : 'Noto Sans';
  const scaleFactor = Math.min(width, height) / 720;
  const fontSize = Math.max(20, Math.round((style.fontSize || 36) * scaleFactor * 1.2));
  const alignment = style.position === 'top' ? 8 : style.position === 'center' ? 5 : 2;
  const marginV = Math.round(height * (style.position === 'center' ? 0.05 : 0.095));
  const marginLR = Math.round(width * 0.07);
  const primary = hexToAssColor(style.textColor || '#FFFFFF', 1);
  const bgOpacity = Math.max(0.15, Math.min(1, style.bgOpacity ?? 0.78));
  const backColour = hexToAssColor(style.bgColor || '#090B11', bgOpacity);
  const outlineColour = '&H00000000';
  const outline = Math.max(3, Math.round(fontSize * 0.12));
  const shadow = Math.max(2, Math.round(fontSize * 0.15));
  const boldFlag = style.bold ? -1 : -1; // Fliki style is always clean bold

  const words = text.replace(/\r?\n/g, ' ').trim().split(/\s+/).filter(Boolean);
  const maxWordsPerChunk = width < height ? 6 : 10;
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += maxWordsPerChunk) {
    chunks.push(words.slice(i, i + maxWordsPerChunk).join(' '));
  }
  if (chunks.length === 0) return '';

  const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1;
  let cursor = 0;
  const events: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const share = (chunks[i].length / totalChars) * duration;
    const start = cursor;
    const end = i === chunks.length - 1 ? duration : Math.min(duration, cursor + Math.max(0.75, share));
    cursor = end;
    const escaped = chunks[i]
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}');
    events.push(`Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Default,,0,0,0,,${escaped}`);
  }

  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${fontSize},${primary},&H000000FF,${outlineColour},${backColour},${boldFlag},0,0,0,100,100,0,0,3,${outline},${shadow},${alignment},${marginLR},${marginLR},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n');
}

async function resolveAssetToLocalFile(rawUrl: string | undefined, jobDir: string, label: string): Promise<string | null> {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // 1. Uploaded media /api/media/:id
  if (trimmed.startsWith('/api/media/')) {
    const id = trimmed.slice('/api/media/'.length).split('?')[0];
    return await findMediaFileById(id);
  }

  // 2. Built-in static character images /src/assets/images/...
  if (trimmed.startsWith('/src/assets/images/')) {
    const rel = path.basename(trimmed.split('?')[0]);
    for (const dir of [STATIC_ASSETS_DIR, path.resolve(DIST_DIR, 'src', 'assets', 'images')]) {
      const full = path.resolve(dir, rel);
      if (isInside(dir, full) && fs.existsSync(full)) return full;
    }
    return null;
  }

  // 3. Built-in royalty-free music /music/...
  if (trimmed.startsWith('/music/')) {
    const rel = path.basename(trimmed.split('?')[0]);
    for (const dir of [PUBLIC_MUSIC_DIR, path.resolve(DIST_DIR, 'music')]) {
      const full = path.resolve(dir, rel);
      if (isInside(dir, full) && fs.existsSync(full)) return full;
    }
    return null;
  }

  // 3.5. Internal API TTS /api/tts?text=...
  if (trimmed.startsWith('/api/tts')) {
    const fullTtsUrl = `http://127.0.0.1:${PORT}${trimmed}`;
    try {
      const res = await fetch(fullTtsUrl, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const dest = path.resolve(jobDir, `${label}.mp3`);
      await fsp.writeFile(dest, Buffer.from(buf));
      return dest;
    } catch {
      return null;
    }
  }

  // 4. Proxied stock URL /api/stock/proxy?url=...
  let remoteStr = trimmed;
  if (trimmed.startsWith('/api/stock/proxy?')) {
    const q = new URLSearchParams(trimmed.slice('/api/stock/proxy?'.length));
    remoteStr = q.get('url') || '';
  }

  // 5. Allowlisted external HTTPS stock URL
  const safeUrl = isSafeStockUrl(remoteStr);
  if (!safeUrl) return null;

  const res = await fetchSafeStockUrl(safeUrl, {
    headers: { 'User-Agent': 'LIMKO-AI-VideoMaker/1.0' },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res || !res.ok || !res.body) {
    return null;
  }
  const declaredLen = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > MAX_REMOTE_MEDIA_BYTES) {
    return null;
  }
  const contentType = res.headers.get('content-type') || '';
  const ext = safeExt(safeUrl.pathname, contentType);
  const dest = path.resolve(jobDir, `${label}${ext === '.bin' ? '.mp4' : ext}`);
  if (!isInside(jobDir, dest)) return null;

  try {
    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength > MAX_REMOTE_MEDIA_BYTES) return null;
    await fsp.writeFile(dest, Buffer.from(arrBuf));
    return dest;
  } catch {
    return null;
  }
}

function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

async function processExportJob(job: ExportJob, payload: ExportRequestBody): Promise<void> {
  const jobDir = path.resolve(JOBS_DIR, job.id);
  await fsp.mkdir(jobDir, { recursive: true });

  const setJob = (patch: Partial<ExportJob>) => {
    if (job.cancelled) return;
    Object.assign(job, patch);
  };

  try {
    setJob({ status: 'processing', progress: 2, stage: 'Preparing media files...' });
    const scenes = (payload.scenes ?? []).slice(0, 40);
    if (scenes.length === 0) throw new Error('Add at least one scene before exporting.');

    const { width, height, crf } = getDimensions(payload.aspectRatio, payload.quality);
    const fps = 30;
    const resolvedScenes: Array<{
      scene: ExportSceneInput;
      duration: number;
      mediaFile: string | null;
      audioFile: string | null;
      charFile: string | null;
    }> = [];

    for (let i = 0; i < scenes.length; i++) {
      if (job.cancelled) return;
      const sc = scenes[i];
      setJob({
        progress: 4 + Math.round((i / scenes.length) * 18),
        stage: `Loading assets for scene ${i + 1} of ${scenes.length}...`,
      });
      const mediaFile = await resolveAssetToLocalFile(sc.mediaUrl, jobDir, `media_${i}`);
      const audioFile = await resolveAssetToLocalFile(sc.audioUrl, jobDir, `audio_${i}`);
      const charFile = await resolveAssetToLocalFile(sc.characterImageUrl, jobDir, `char_${i}`);
      let duration = Math.max(1.5, Math.min(120, Number(sc.duration) || 5));
      if (audioFile) {
        const audioDur = await probeDuration(audioFile);
        if (audioDur && audioDur > duration) {
          duration = Math.min(120, Math.ceil((audioDur + 0.3) * 10) / 10);
        }
      }
      resolvedScenes.push({ scene: sc, duration, mediaFile, audioFile, charFile });
    }

    const musicFile = payload.music?.url
      ? await resolveAssetToLocalFile(payload.music.url, jobDir, 'bgm')
      : null;

    // Render normalized per-scene clips
    const clipPaths: string[] = [];
    for (let i = 0; i < resolvedScenes.length; i++) {
      if (job.cancelled) return;
      const { scene, duration, mediaFile, audioFile, charFile } = resolvedScenes[i];
      const outClip = path.join(jobDir, `scene_${i}.mp4`);
      clipPaths.push(outClip);

      const basePct = 22 + (i / resolvedScenes.length) * 45;
      const spanPct = 45 / resolvedScenes.length;
      setJob({
        progress: Math.round(basePct),
        stage: `Rendering scene ${i + 1} of ${resolvedScenes.length}...`,
      });

      const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1'];
      let inputIdx = 0;

      let baseVideoLabel = '';
      const filters: string[] = [];

      if (mediaFile && scene.mediaType === 'video') {
        args.push('-stream_loop', '-1', '-t', duration.toFixed(2), '-i', mediaFile);
        const vIdx = inputIdx++;
        filters.push(
          `[${vIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},setsar=1,format=yuv420p[vbase]`
        );
        baseVideoLabel = '[vbase]';
      } else if (mediaFile && scene.mediaType === 'image') {
        const motion = scene.motion || 'zoom-in';
        const usesZoompan = motion === 'zoom-in' || motion === 'zoom-out';
        if (usesZoompan) {
          // zoompan generates totalFrames from a single frame; -loop 1 would multiply duration
          args.push('-i', mediaFile);
        } else {
          args.push('-loop', '1', '-t', duration.toFixed(2), '-i', mediaFile);
        }
        const vIdx = inputIdx++;
        const totalFrames = Math.max(1, Math.round(duration * fps));
        const panW = Math.round((width * 1.18) / 2) * 2;
        const panH = Math.round((height * 1.18) / 2) * 2;
        if (motion === 'zoom-in') {
          filters.push(
            `[${vIdx}:v]scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='min(zoom+0.0008,1.16)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=${fps},setsar=1,format=yuv420p[vbase]`
          );
        } else if (motion === 'zoom-out') {
          filters.push(
            `[${vIdx}:v]scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='max(1.16-0.0008*on,1.0)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=${fps},setsar=1,format=yuv420p[vbase]`
          );
        } else if (motion === 'pan-right') {
          filters.push(
            `[${vIdx}:v]scale=${panW}:${panH}:force_original_aspect_ratio=increase,crop=${panW}:${height},crop=${width}:${height}:x='(in_w-out_w)*t/${duration.toFixed(2)}':y=0,fps=${fps},setsar=1,format=yuv420p[vbase]`
          );
        } else if (motion === 'pan-left') {
          filters.push(
            `[${vIdx}:v]scale=${panW}:${panH}:force_original_aspect_ratio=increase,crop=${panW}:${height},crop=${width}:${height}:x='(in_w-out_w)*(1-t/${duration.toFixed(2)})':y=0,fps=${fps},setsar=1,format=yuv420p[vbase]`
          );
        } else {
          filters.push(
            `[${vIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},setsar=1,format=yuv420p[vbase]`
          );
        }
        baseVideoLabel = '[vbase]';
      } else {
        // Clean cinematic purple/indigo canvas when scene has no video/image assigned yet
        args.push('-f', 'lavfi', '-t', duration.toFixed(2), '-i', `color=c=#2E1065:s=${width}x${height}:r=${fps}`);
        const vIdx = inputIdx++;
        filters.push(`[${vIdx}:v]setsar=1,format=yuv420p[vbase]`);
        baseVideoLabel = '[vbase]';
      }

      // Optional animated character overlay
      if (charFile) {
        const charExt = path.extname(charFile).toLowerCase();
        const isCharVideo = ['.mp4', '.webm', '.mov', '.gif'].includes(charExt);
        if (isCharVideo) {
          args.push('-stream_loop', '-1', '-t', duration.toFixed(2), '-i', charFile);
        } else {
          args.push('-loop', '1', '-t', duration.toFixed(2), '-i', charFile);
        }
        const cIdx = inputIdx++;
        const scaleRatio = Math.max(0.14, Math.min(0.48, scene.characterScale ?? 0.28));
        const charH = Math.round((height * scaleRatio) / 2) * 2;
        filters.push(`[${cIdx}:v]scale=-2:${charH},format=rgba[cscaled]`);

        const pos = scene.characterPosition || 'right';
        const padX = Math.round(width * 0.04);
        const padY = Math.round(height * (payload.subtitles?.enabled && payload.subtitles.position === 'bottom' ? 0.16 : 0.04));
        const xExpr =
          pos.includes('left') ? `${padX}` : pos.includes('center') ? `(W-w)/2` : `W-w-${padX}`;
        const baseY = `H-h-${padY}`;
        const anim = scene.characterAnimation || 'float';
        let yExpr = baseY;
        if (anim === 'float') {
          yExpr = `${baseY}+6*sin(2*PI*t/3.0)`;
        } else if (anim === 'talk') {
          yExpr = `${baseY}+5*sin(2*PI*t/0.65)`;
        } else if (anim === 'slide') {
          yExpr = `if(lt(t,0.45), ${baseY}+40*(1-t/0.45), ${baseY}+4*sin(2*PI*t/3.2))`;
        }

        filters.push(`${baseVideoLabel}[cscaled]overlay=x='${xExpr}':y='${yExpr}':shortest=1:format=auto[vchar]`);
        baseVideoLabel = '[vchar]';
      }

      // Optional burned-in ASS subtitles (supports Hindi Devanagari & English)
      const subText = (scene.subtitleText || '').trim();
      if (payload.subtitles?.enabled && subText) {
        const assContent = buildAssSubtitle(subText, duration, width, height, payload.subtitles);
        if (assContent) {
          const assPath = path.join(jobDir, `sub_${i}.ass`);
          await fsp.writeFile(assPath, assContent, 'utf8');
          filters.push(`${baseVideoLabel}ass='${escapeFilterPath(assPath)}'[vsub]`);
          baseVideoLabel = '[vsub]';
        }
      }

      // Audio input (recorded/uploaded voice or silence)
      let audioLabel = '';
      if (audioFile) {
        args.push('-i', audioFile);
        const aIdx = inputIdx++;
        filters.push(
          `[${aIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,equalizer=f=1000:width_type=o:width=2:g=2,bass=g=3,treble=g=1,apad=whole_dur=${duration.toFixed(2)},atrim=0:${duration.toFixed(2)}[aout]`
        );
        audioLabel = '[aout]';
      } else {
        args.push('-f', 'lavfi', '-t', duration.toFixed(2), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
        const aIdx = inputIdx++;
        filters.push(`[${aIdx}:a]atrim=0:${duration.toFixed(2)}[aout]`);
        audioLabel = '[aout]';
      }

      args.push(
        '-filter_complex', filters.join(';'),
        '-map', baseVideoLabel,
        '-map', audioLabel,
        '-t', duration.toFixed(2),
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-tune', 'zerolatency',
        '-crf', '30',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-ar', '44100',
        '-ac', '2',
        outClip
      );

      await runProcess('ffmpeg', args, {
        onSpawn: (p) => { job.activeProc = p; },
        onProgress: (sec) => {
          const frac = Math.min(1, sec / duration);
          setJob({ progress: Math.round(basePct + frac * spanPct) });
        },
        timeoutMs: 180_000,
      });
    }

    if (job.cancelled) return;

    // Combine scenes (with transitions when enabled)
    setJob({ progress: 69, stage: 'Combining scenes and transitions...' });
    const combinedPath = path.join(jobDir, 'combined.mp4');
    let totalDuration = resolvedScenes.reduce((acc, s) => acc + s.duration, 0);

    const hasTransitions =
      resolvedScenes.length > 1 &&
      resolvedScenes.slice(1).some((s) => s.scene.transition && s.scene.transition !== 'none');

    if (resolvedScenes.length === 1) {
      await fsp.copyFile(clipPaths[0], combinedPath);
    } else if (hasTransitions) {
      try {
        const cArgs: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1'];
        for (const p of clipPaths) cArgs.push('-i', p);
        const vFilters: string[] = [];
        const aFilters: string[] = [];
        let prevV = '[0:v]';
        let prevA = '[0:a]';
        let runningDur = resolvedScenes[0].duration;

        for (let i = 1; i < resolvedScenes.length; i++) {
          const rawTrans = resolvedScenes[i].scene.transition || 'none';
          const allowedTrans = new Set(['fade', 'slideleft', 'wipeleft', 'circleopen']);
          const tName = allowedTrans.has(rawTrans) ? rawTrans : 'fade';
          const tDur =
            rawTrans === 'none'
              ? 0.05
              : Math.min(0.45, resolvedScenes[i - 1].duration * 0.3, resolvedScenes[i].duration * 0.3);
          const offset = Math.max(0.1, runningDur - tDur);
          const nextV = i === resolvedScenes.length - 1 ? '[vout]' : `[vx${i}]`;
          const nextA = i === resolvedScenes.length - 1 ? '[aout]' : `[ax${i}]`;
          vFilters.push(`${prevV}[${i}:v]xfade=transition=${tName}:duration=${tDur.toFixed(2)}:offset=${offset.toFixed(2)}${nextV}`);
          aFilters.push(`${prevA}[${i}:a]acrossfade=d=${tDur.toFixed(2)}${nextA}`);
          prevV = nextV;
          prevA = nextA;
          runningDur = offset + resolvedScenes[i].duration;
        }
        totalDuration = runningDur;
        cArgs.push(
          '-filter_complex', [...vFilters, ...aFilters].join(';'),
          '-map', '[vout]',
          '-map', '[aout]',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', crf,
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '128k',
          combinedPath
        );
        await runProcess('ffmpeg', cArgs, {
          onSpawn: (p) => { job.activeProc = p; },
          onProgress: (sec) => {
            setJob({ progress: 69 + Math.round(Math.min(1, sec / totalDuration) * 16) });
          },
        });
      } catch {
        // Fallback to reliable concat filter if xfade fails
        const cArgs: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];
        for (const p of clipPaths) cArgs.push('-i', p);
        const inputs = clipPaths.map((_, i) => `[${i}:v][${i}:a]`).join('');
        cArgs.push(
          '-filter_complex', `${inputs}concat=n=${clipPaths.length}:v=1:a=1[vout][aout]`,
          '-map', '[vout]', '-map', '[aout]',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '128k',
          combinedPath
        );
        await runProcess('ffmpeg', cArgs, { onSpawn: (p) => { job.activeProc = p; } });
        totalDuration = resolvedScenes.reduce((acc, s) => acc + s.duration, 0);
      }
    } else {
      const listPath = path.join(jobDir, 'concat.txt');
      const listBody = clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
      await fsp.writeFile(listPath, listBody, 'utf8');
      await runProcess(
        'ffmpeg',
        ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', combinedPath],
        { onSpawn: (p) => { job.activeProc = p; } }
      );
    }

    if (job.cancelled) return;

    // Mix optional background music + final faststart MP4
    const finalPath = path.join(jobDir, 'final.mp4');
    if (musicFile) {
      setJob({ progress: 86, stage: 'Mixing background music and finalizing MP4...' });
      const vol = Math.max(0.02, Math.min(1, Number(payload.music?.volume) || 0.2));
      const fadeIn = Math.max(0, Math.min(5, Number(payload.music?.fadeIn) || 1));
      const fadeOut = Math.max(0, Math.min(5, Number(payload.music?.fadeOut) || 1.5));
      const fadeOutStart = Math.max(0, totalDuration - fadeOut);
      const mFilter = [
        `[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${totalDuration.toFixed(2)},volume=${vol.toFixed(3)},afade=t=in:st=0:d=${fadeIn.toFixed(2)},afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOut.toFixed(2)}[bgm]`,
        `[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]`,
      ].join(';');

      await runProcess(
        'ffmpeg',
        [
          '-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1',
          '-i', combinedPath,
          '-stream_loop', '-1', '-i', musicFile,
          '-filter_complex', mFilter,
          '-map', '0:v',
          '-map', '[aout]',
          '-t', totalDuration.toFixed(2),
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          finalPath,
        ],
        {
          onSpawn: (p) => { job.activeProc = p; },
          onProgress: (sec) => {
            setJob({ progress: 86 + Math.round(Math.min(1, sec / totalDuration) * 13) });
          },
        }
      );
    } else {
      setJob({ progress: 92, stage: 'Finalizing MP4 for playback...' });
      await runProcess(
        'ffmpeg',
        ['-y', '-hide_banner', '-loglevel', 'error', '-i', combinedPath, '-c', 'copy', '-movflags', '+faststart', finalPath],
        { onSpawn: (p) => { job.activeProc = p; } }
      );
    }

    if (job.cancelled) return;
    const stat = await fsp.stat(finalPath);
    const actualDur = (await probeDuration(finalPath)) ?? totalDuration;

    setJob({
      status: 'done',
      progress: 100,
      stage: 'MP4 export complete.',
      outputPath: finalPath,
      fileSize: stat.size,
      duration: Math.round(actualDur * 10) / 10,
      activeProc: undefined,
    });
  } catch (err) {
    if (job.cancelled) return;
    const message = err instanceof Error ? err.message : 'Video rendering failed.';
    setJob({
      status: 'error',
      stage: 'Export failed',
      error: message,
      activeProc: undefined,
    });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  // Ensure installed PWAs always fetch the latest service worker, manifest, and HTML shell
  app.use((req, res, next) => {
    if (req.path === '/sw.js' || req.path === '/manifest.webmanifest' || req.path === '/index.html') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  const ffmpegReady = await checkFfmpeg();

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
      filename: (_req, file, cb) => {
        const id = crypto.randomUUID();
        const ext = safeExt(file.originalname, file.mimetype);
        cb(null, `${id}${ext}`);
      },
    }),
    limits: { fileSize: 150 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = safeExt(file.originalname, file.mimetype);
      if (ext === '.bin') {
        cb(new Error('Unsupported media format. Upload MP4, WebM, MOV, MP3, WAV, PNG, JPG, or WebP.'));
      } else {
        cb(null, true);
      }
    },
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      ffmpeg: ffmpegReady,
      pexelsConfigured: Boolean(process.env.PEXELS_API_KEY?.trim()),
      mode: 'free-local',
    });
  });

  // Free, zero-key Hindi/Hinglish -> English translation helper for accurate visual matching (subtitles stay original)
  const translateCache = new Map<string, string>();
  const translateOne = async (raw: string): Promise<string> => {
    const clean = raw.trim().slice(0, 260);
    if (!clean) return '';
    const cached = translateCache.get(clean);
    if (cached !== undefined) return cached;
    try {
      const u = new URL('https://api.mymemory.translated.net/get');
      u.searchParams.set('q', clean);
      u.searchParams.set('langpair', 'hi|en');
      const r = await fetch(u, { signal: AbortSignal.timeout(2800) });
      if (!r.ok) return clean;
      const d = (await r.json()) as { responseStatus?: number; responseData?: { translatedText?: string } };
      const out = (d.responseData?.translatedText || '').trim();
      if (!out || /MYMEMORY WARNING/i.test(out) || d.responseStatus === 429) return clean;
      if (translateCache.size >= 500) {
        const firstKey = translateCache.keys().next().value;
        if (firstKey !== undefined) translateCache.delete(firstKey);
      }
      translateCache.set(clean, out);
      return out;
    } catch {
      return clean;
    }
  };

  app.post('/api/translate', async (req, res) => {
    const body = req.body as { texts?: unknown };
    if (!body || !Array.isArray(body.texts)) {
      res.status(400).json({ error: 'texts array required' });
      return;
    }
    const items = body.texts.slice(0, 16).map((t) => (typeof t === 'string' ? t : ''));
    const results: string[] = new Array(items.length).fill('');
    const concurrency = 3;
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (cursor < items.length) {
          const idx = cursor++;
          results[idx] = await translateOne(items[idx]);
        }
      })
    );
    res.json({ translations: results });
  });

  app.get('/api/stock/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const orientation = String(req.query.orientation || 'all').toLowerCase();
    const source = String(req.query.source || 'auto').toLowerCase();
    const mediaType = String(req.query.media_type || 'all').toLowerCase();
    const page = Math.max(1, Math.min(15, Number(req.query.page) || 1));
    const perPage = Math.max(1, Math.min(24, Number(req.query.per_page) || 16));

    if (!q) {
      res.status(400).json({ error: 'Please enter a search keyword.' });
      return;
    }

    const wantVideos = mediaType === 'all' || mediaType === 'video';
    const wantImages = mediaType === 'all' || mediaType === 'image';
    const spaceQuery = isSpaceOrScienceQuery(q);

    const warnings: string[] = [];
    const sourcesUsed: string[] = [];
    const allClips: RankedClip[] = [];
    const tasks: Array<Promise<void>> = [];

    if (wantVideos && (source === 'auto' || source === 'pexels') && process.env.PEXELS_API_KEY?.trim()) {
      tasks.push(
        searchPexels(q, orientation, perPage, page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Pexels');
            allClips.push(...list);
          })
          .catch(() => {
            warnings.push('Pexels search temporarily unavailable.');
          })
      );
    }

    if (wantImages && (source === 'auto' || source === 'openverse')) {
      tasks.push(
        searchOpenverseImages(q, orientation, Math.max(perPage, 20), page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Openverse');
            allClips.push(...list);
          })
          .catch(() => {
            warnings.push('Openverse photo search temporarily unavailable.');
          })
      );
    }

    // Run Wikipedia in parallel with Openverse — excels at exact animals, landmarks, foods, festivals & places
    if (wantImages && (source === 'auto' || source === 'wikipedia') && page <= 3) {
      tasks.push(
        searchWikipediaImages(q, Math.min(perPage, 10), page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Wikipedia');
            allClips.push(...list);
          })
          .catch(() => {
            if (source === 'wikipedia') warnings.push('Wikipedia photo search temporarily unavailable.');
          })
      );
    }

    if (wantVideos && (source === 'auto' || source === 'wikimedia')) {
      tasks.push(
        searchWikimedia(q, Math.min(perPage, 8), page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Wikimedia Commons');
            allClips.push(...list);
          })
          .catch(() => {
            warnings.push('Wikimedia Commons search is busy right now.');
          })
      );
    }

    if (wantVideos && (source === 'auto' || source === 'archive')) {
      tasks.push(
        searchInternetArchiveVideos(q, Math.min(perPage, 4), page)
          .then((list) => {
            if (list.length) sourcesUsed.push('Internet Archive');
            allClips.push(...list);
          })
          .catch(() => {
            warnings.push('Internet Archive video search temporarily unavailable.');
          })
      );
    }

    if (source === 'nasa' || (source === 'auto' && spaceQuery)) {
      if (wantVideos) {
        tasks.push(
          searchNasa(q, Math.min(perPage, 6), page)
            .then((list) => {
              if (list.length) sourcesUsed.push('NASA');
              allClips.push(...list);
            })
            .catch(() => {
              warnings.push('NASA video library could not be reached right now.');
            })
        );
      }
      if (wantImages) {
        tasks.push(
          searchNasaImages(q, Math.min(perPage, 6), page)
            .then((list) => {
              if (list.length && !sourcesUsed.includes('NASA')) sourcesUsed.push('NASA');
              allClips.push(...list);
            })
            .catch(() => undefined)
        );
      }
    }

    await Promise.all(tasks);

    // Score every clip strictly against the query tokens (title + tags + description)
    for (const c of allClips) {
      c.relevance = scoreClipRelevance(c, q, orientation);
    }

    // Drop junk and zero-match clips whenever any genuinely relevant clip exists
    const nonJunk = allClips.filter((c) => (c.relevance ?? 0) > -150);
    const positive = nonJunk.filter((c) => (c.relevance ?? 0) > 0);
    const pool = positive.length > 0 ? positive : nonJunk;

    // Deduplicate by URL, normalized title, and cap repeat uploads from the same photographer/album
    pool.sort((a, b) => (b.relevance ?? 0) - (a.relevance ?? 0));
    const seenUrls = new Set<string>();
    const seenTitles = new Set<string>();
    const authorCounts = new Map<string, number>();
    const unique: StockClip[] = [];
    for (const c of pool) {
      const normUrl = c.videoUrl.split('?')[0].toLowerCase();
      const normTitle = c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (seenUrls.has(normUrl)) continue;
      if (normTitle.length > 6 && seenTitles.has(`${c.mediaType}:${normTitle}`)) continue;
      const authorKey = (c.author || '').toLowerCase().trim();
      const isGenericAuthor = !authorKey || authorKey === 'wikimedia commons' || authorKey === 'openverse creator' || authorKey === 'nasa';
      if (!isGenericAuthor && (authorCounts.get(authorKey) ?? 0) >= 2 && unique.length >= 2) {
        continue;
      }
      seenUrls.add(normUrl);
      if (normTitle.length > 6) seenTitles.add(`${c.mediaType}:${normTitle}`);
      if (!isGenericAuthor) authorCounts.set(authorKey, (authorCounts.get(authorKey) ?? 0) + 1);
      // Strip internal scoring fields before sending over HTTP
      const { _tags: _t, _subSource: _s, _rawTitle: _r, ...publicClip } = c;
      unique.push(publicClip);
      if (unique.length >= perPage) break;
    }

    res.json({
      query: q,
      page,
      clips: unique,
      sourcesUsed: Array.from(new Set(sourcesUsed)),
      warnings: unique.length > 0 ? [] : warnings,
    });
  });

  app.get('/api/stock/proxy', async (req, res) => {
    const raw = String(req.query.url || '');
    const safeUrl = isSafeStockUrl(raw);
    if (!safeUrl) {
      res.status(400).json({ error: 'Disallowed or invalid media URL.' });
      return;
    }

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'LIMKO-AI-VideoMaker/1.0',
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }
      const upstream = await fetchSafeStockUrl(safeUrl, { headers, signal: AbortSignal.timeout(30_000) });
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: `Upstream returned ${upstream.status}` });
        return;
      }
      res.status(upstream.status);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control'];
      for (const h of passHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.headers.get('cache-control')) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
      if (upstream.body) {
        const nodeStream = Readable.fromWeb(upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        res.on('close', () => nodeStream.destroy());
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).json({ error: 'Could not stream stock clip from source.' });
    }
  });

  app.post('/api/media/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file provided.' });
        return;
      }
      const id = path.basename(file.filename, path.extname(file.filename));
      res.json({
        id,
        url: `/api/media/${id}`,
        filename: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
      });
    });
  });

  app.get('/api/media/:id', async (req, res) => {
    const id = String(req.params.id || '');
    const filePath = await findMediaFileById(id);
    if (!filePath) {
      res.status(404).json({ error: 'Media file not found or expired.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    streamFileWithRange(req, res, filePath);
  });

  app.post('/api/image-to-motion', async (req, res) => {
    if (!ffmpegReady) {
      res.status(503).json({ error: 'FFmpeg is unavailable on this server.' });
      return;
    }
    try {
      const { imageUrl, aspectRatio = '16:9', duration = 5, motion = 'zoom-in', quality = '720p' } = req.body ?? {};
      const tempDir = path.join(JOBS_DIR, `itm-${crypto.randomUUID()}`);
      await fsp.mkdir(tempDir, { recursive: true });
      const imgFile = await resolveAssetToLocalFile(String(imageUrl || ''), tempDir, 'source');
      if (!imgFile) {
        await fsp.rm(tempDir, { recursive: true, force: true });
        res.status(400).json({ error: 'Please provide a valid uploaded or built-in image.' });
        return;
      }
      const { width, height, crf } = getDimensions(aspectRatio, quality);
      const dur = Math.max(2, Math.min(20, Number(duration) || 5));
      const fps = 30;
      const frames = Math.round(dur * fps);
      const usesZoompan = motion === 'zoom-in' || motion === 'zoom-out';
      const panW = Math.round((width * 1.2) / 2) * 2;
      const panH = Math.round((height * 1.2) / 2) * 2;
      let vf = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},setsar=1,format=yuv420p`;
      if (motion === 'zoom-in') {
        vf = `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='min(zoom+0.001,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${width}x${height}:fps=${fps},setsar=1,format=yuv420p`;
      } else if (motion === 'zoom-out') {
        vf = `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='max(1.18-0.001*on,1.0)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${width}x${height}:fps=${fps},setsar=1,format=yuv420p`;
      } else if (motion === 'pan-right') {
        vf = `scale=${panW}:${panH}:force_original_aspect_ratio=increase,crop=${panW}:${height},crop=${width}:${height}:x='(in_w-out_w)*t/${dur.toFixed(2)}':y=0,fps=${fps},setsar=1,format=yuv420p`;
      } else if (motion === 'pan-left') {
        vf = `scale=${panW}:${panH}:force_original_aspect_ratio=increase,crop=${panW}:${height},crop=${width}:${height}:x='(in_w-out_w)*(1-t/${dur.toFixed(2)})':y=0,fps=${fps},setsar=1,format=yuv420p`;
      }

      const outId = crypto.randomUUID();
      const outFile = path.join(MEDIA_DIR, `${outId}.mp4`);
      const itmArgs = ['-y', '-hide_banner', '-loglevel', 'error'];
      if (usesZoompan) {
        itmArgs.push('-i', imgFile);
      } else {
        itmArgs.push('-loop', '1', '-t', dur.toFixed(2), '-i', imgFile);
      }
      itmArgs.push(
        '-vf', vf,
        '-t', dur.toFixed(2),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        outFile
      );
      await runProcess('ffmpeg', itmArgs);
      await fsp.rm(tempDir, { recursive: true, force: true });
      const stat = await fsp.stat(outFile);
      res.json({ id: outId, url: `/api/media/${outId}`, duration: dur, width, height, size: stat.size });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Motion rendering failed.' });
    }
  });

  app.post('/api/audio/convert', async (req, res) => {
    if (!ffmpegReady) {
      res.status(503).json({ error: 'FFmpeg is unavailable on this server.' });
      return;
    }
    try {
      const { audioUrl, format = 'mp3', speed = 1 } = req.body ?? {};
      const tempDir = path.join(JOBS_DIR, `aud-${crypto.randomUUID()}`);
      await fsp.mkdir(tempDir, { recursive: true });
      const inFile = await resolveAssetToLocalFile(String(audioUrl || ''), tempDir, 'in');
      if (!inFile) {
        await fsp.rm(tempDir, { recursive: true, force: true });
        res.status(400).json({ error: 'Audio file not found.' });
        return;
      }
      const ext = format === 'wav' ? '.wav' : '.mp3';
      const spd = Math.max(0.5, Math.min(2, Number(speed) || 1));
      const outId = crypto.randomUUID();
      const outFile = path.join(MEDIA_DIR, `${outId}${ext}`);
      const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', inFile];
      if (Math.abs(spd - 1) > 0.02) {
        args.push('-af', `atempo=${spd.toFixed(2)}`);
      }
      if (ext === '.mp3') {
        args.push('-c:a', 'libmp3lame', '-b:a', '128k', outFile);
      } else {
        args.push('-c:a', 'pcm_s16le', '-ar', '44100', outFile);
      }
      await runProcess('ffmpeg', args);
      await fsp.rm(tempDir, { recursive: true, force: true });
      res.json({ id: outId, url: `/api/media/${outId}`, format: ext.slice(1) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Audio conversion failed.' });
    }
  });

  app.get('/api/tts', async (req, res) => {
    const text = String(req.query.text || '').trim().slice(0, 500);
    const lang = String(req.query.lang || 'hi').trim() === 'en' ? 'en' : 'hi';
    if (!text) {
      res.status(400).json({ error: 'Text required.' });
      return;
    }
    try {
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=${lang}&client=tw-ob`;
      const tRes = await fetch(ttsUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!tRes.ok) {
        res.status(502).json({ error: 'TTS upstream failed.' });
        return;
      }
      const buf = await tRes.arrayBuffer();
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(Buffer.from(buf));
    } catch {
      res.status(500).json({ error: 'TTS generation failed.' });
    }
  });

  app.post('/api/export', (req, res) => {
    if (!ffmpegReady) {
      res.status(503).json({ error: 'Server FFmpeg is unavailable. Use local browser export instead.' });
      return;
    }
    const body = req.body as ExportRequestBody;
    if (!body || !Array.isArray(body.scenes) || body.scenes.length === 0) {
      res.status(400).json({ error: 'At least one scene is required to export.' });
      return;
    }
    const id = crypto.randomUUID();
    const job: ExportJob = {
      id,
      title: String(body.title || 'limko-video').slice(0, 80),
      status: 'queued',
      progress: 0,
      stage: 'Queued for rendering...',
      createdAt: Date.now(),
    };
    jobs.set(id, job);
    void processExportJob(job, body);
    res.json({ jobId: id });
  });

  app.get('/api/export/:jobId/status', (req, res) => {
    const id = String(req.params.jobId || '');
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const job = jobs.get(id);
    if (!job) {
      res.status(404).json({ error: 'Export job not found.' });
      return;
    }
    res.json({
      id: job.id,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      error: job.error,
      fileSize: job.fileSize,
      duration: job.duration,
      downloadUrl: job.status === 'done' ? `/api/export/${job.id}/download` : undefined,
    });
  });

  app.get('/api/export/:jobId/download', (req, res) => {
    const id = String(req.params.jobId || '');
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const job = jobs.get(id);
    if (!job || job.status !== 'done' || !job.outputPath || !fs.existsSync(job.outputPath)) {
      res.status(404).json({ error: 'Rendered MP4 is not ready or has expired.' });
      return;
    }
    const safeName = `${job.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'limko-video'}.mp4`;
    const isInline = req.query.inline === '1' || req.query.inline === 'true';
    streamFileWithRange(req, res, job.outputPath, isInline ? undefined : safeName);
  });

  app.post('/api/export/:jobId/cancel', (req, res) => {
    const id = String(req.params.jobId || '');
    const job = jobs.get(id);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    job.cancelled = true;
    job.status = 'cancelled';
    job.stage = 'Export cancelled.';
    if (job.activeProc) {
      job.activeProc.kill('SIGKILL');
      job.activeProc = undefined;
    }
    res.json({ ok: true });
  });

  if (IS_PROD && fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get(/.*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LIMKO AI listening on http://localhost:${PORT} (FFmpeg: ${ffmpegReady ? 'ready' : 'unavailable'})`);
  });
}

void startServer();
