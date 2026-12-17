import type { CharacterAsset, GeneratedClipItem, MusicTrack, Project, StudioSettings } from '../types';
import { DEFAULT_SETTINGS, uid } from './format';

const LS_PROJECTS = 'limko_ai_projects_v1';
const LS_SETTINGS = 'limko_ai_settings_v1';
const LS_CHARACTERS = 'limko_ai_characters_v1';
const LS_MUSIC = 'limko_ai_music_v1';
const LS_CLIPS = 'limko_ai_motion_clips_v1';
const LS_USED_MEDIA = 'limko_ai_used_media_v1';

const DB_NAME = 'limko_ai_media_store';
const DB_VERSION = 1;
const STORE_BLOBS = 'blobs';

const objectUrlCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open IndexedDB.'));
  });
  return dbPromise;
}

export function isIdbUrl(url?: string): boolean {
  return Boolean(url && url.startsWith('idb:'));
}

export async function saveBlob(blob: Blob): Promise<string> {
  const key = uid('blob');
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save media locally.'));
  });
  const idbRef = `idb:${key}`;
  objectUrlCache.set(idbRef, URL.createObjectURL(blob));
  return idbRef;
}

export async function getBlob(idbRef: string): Promise<Blob | null> {
  if (!isIdbUrl(idbRef)) return null;
  const key = idbRef.slice(4);
  const db = await openDb();
  return await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_BLOBS).get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error || new Error('Failed to read media.'));
  });
}

export async function resolvePlayableUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (!isIdbUrl(url)) return url;
  const cached = objectUrlCache.get(url);
  if (cached) return cached;
  const blob = await getBlob(url);
  if (!blob) return undefined;
  const objUrl = URL.createObjectURL(blob);
  objectUrlCache.set(url, objUrl);
  return objUrl;
}

export function getCachedObjectUrl(url?: string): string | undefined {
  if (!url) return undefined;
  if (!isIdbUrl(url)) return url;
  return objectUrlCache.get(url);
}

export async function uploadBlobToServer(blob: Blob, filename: string): Promise<string> {
  const fd = new FormData();
  fd.append('file', blob, filename);
  const res = await fetch('/api/media/upload', { method: 'POST', body: fd });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Failed to upload file for export.');
  }
  return data.url;
}

export async function ensureServerMediaUrl(url: string | undefined, fallbackName: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (isIdbUrl(url)) {
    const blob = await getBlob(url);
    if (!blob) throw new Error('A local media file is missing from browser storage. Please re-upload it.');
    const ext = extensionFromMime(blob.type, fallbackName);
    return await uploadBlobToServer(blob, ext);
  }
  return url;
}

function extensionFromMime(mime: string, fallbackName: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('mp4')) return `${fallbackName}.mp4`;
  if (m.includes('webm') && m.includes('audio')) return `${fallbackName}.webm`;
  if (m.includes('webm')) return `${fallbackName}.webm`;
  if (m.includes('quicktime')) return `${fallbackName}.mov`;
  if (m.includes('mpeg')) return `${fallbackName}.mp3`;
  if (m.includes('wav')) return `${fallbackName}.wav`;
  if (m.includes('ogg')) return `${fallbackName}.ogg`;
  if (m.includes('png')) return `${fallbackName}.png`;
  if (m.includes('jpeg') || m.includes('jpg')) return `${fallbackName}.jpg`;
  if (m.includes('webp')) return `${fallbackName}.webp`;
  return fallbackName;
}

export async function clearUnusedBlobs(referencedRefs: Set<string>): Promise<void> {
  try {
    const db = await openDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).getAllKeys();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const toDelete = keys.filter((k) => typeof k === 'string' && !referencedRefs.has(`idb:${k}`));
    if (toDelete.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      const store = tx.objectStore(STORE_BLOBS);
      for (const k of toDelete) store.delete(k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function estimateStorageUsage(): Promise<{ usedBytes: number; quotaBytes: number } | null> {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return { usedBytes: est.usage ?? 0, quotaBytes: est.quota ?? 0 };
    }
  } catch {
    // ignore
  }
  return null;
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage quota exceeded — caller already stays responsive in memory
  }
}

export function loadProjects(): Project[] {
  const list = safeReadJson<Project[]>(LS_PROJECTS, []);
  return Array.isArray(list) ? list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : [];
}

export function saveProjects(projects: Project[]): void {
  safeWriteJson(LS_PROJECTS, projects);
}

export function loadUsedMediaUrls(): string[] {
  const list = safeReadJson<string[]>(LS_USED_MEDIA, []);
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x.length > 0) : [];
}

export function recordUsedMediaUrls(urls: string[]): void {
  if (urls.length === 0) return;
  const existing = loadUsedMediaUrls();
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const u of [...urls, ...existing]) {
    if (!u || seen.has(u)) continue;
    seen.add(u);
    merged.push(u);
    if (merged.length >= 300) break;
  }
  safeWriteJson(LS_USED_MEDIA, merged);
}

export function loadSettings(): StudioSettings {
  const saved = safeReadJson<Partial<StudioSettings>>(LS_SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    defaultSubtitles: {
      ...DEFAULT_SETTINGS.defaultSubtitles,
      ...(saved.defaultSubtitles || {}),
    },
  };
}

export function saveSettings(settings: StudioSettings): void {
  safeWriteJson(LS_SETTINGS, settings);
}

export function loadCustomCharacters(): CharacterAsset[] {
  const list = safeReadJson<CharacterAsset[]>(LS_CHARACTERS, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomCharacters(list: CharacterAsset[]): void {
  safeWriteJson(LS_CHARACTERS, list);
}

export function loadCustomMusic(): MusicTrack[] {
  const list = safeReadJson<MusicTrack[]>(LS_MUSIC, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomMusic(list: MusicTrack[]): void {
  safeWriteJson(LS_MUSIC, list);
}

export function loadMotionClips(): GeneratedClipItem[] {
  const list = safeReadJson<GeneratedClipItem[]>(LS_CLIPS, []);
  return Array.isArray(list) ? list : [];
}

export function saveMotionClips(list: GeneratedClipItem[]): void {
  safeWriteJson(LS_CLIPS, list);
}

export function probeAudioDuration(fileOrUrl: File | Blob | string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const isString = typeof fileOrUrl === 'string';
    const src = isString ? fileOrUrl : URL.createObjectURL(fileOrUrl);
    const cleanup = () => {
      if (!isString) URL.revokeObjectURL(src);
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 && audio.duration !== Infinity ? audio.duration : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = src;
  });
}

export function probeVideoDuration(fileOrUrl: File | Blob | string): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const isString = typeof fileOrUrl === 'string';
    const src = isString ? fileOrUrl : URL.createObjectURL(fileOrUrl);
    const cleanup = () => {
      if (!isString) URL.revokeObjectURL(src);
    };
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 && video.duration !== Infinity ? video.duration : 0;
      cleanup();
      resolve(dur);
    };
    video.onerror = () => {
      cleanup();
      resolve(0);
    };
    video.src = src;
  });
}
