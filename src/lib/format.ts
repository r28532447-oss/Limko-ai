import type { Project, Scene, StudioSettings, SubtitleStyle } from '../types';

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatDurationShort(seconds: number): string {
  const s = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  if (s < 60) return `${Math.round(s * 10) / 10}s`;
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function totalProjectDuration(project: Project): number {
  return project.scenes.reduce((acc, sc) => acc + Math.max(1.5, Number(sc.duration) || 0), 0);
}

export const DEFAULT_SUBTITLES: SubtitleStyle = {
  enabled: true,
  fontSize: 32,
  textColor: '#FFFFFF',
  bgColor: '#090B11',
  bgOpacity: 0.72,
  position: 'bottom',
  bold: true,
};

export const DEFAULT_SETTINGS: StudioSettings = {
  defaultLanguage: 'auto',
  defaultAspectRatio: '9:16',
  defaultQuality: '720p',
  defaultVoiceName: '',
  defaultVoiceRate: 1.0,
  defaultVoicePitch: 1.0,
  defaultSubtitles: { ...DEFAULT_SUBTITLES },
  preferredExportEngine: 'auto',
};

export function createEmptyScene(index: number, settings?: StudioSettings): Scene {
  return {
    id: uid('sc'),
    title: `Scene ${index + 1}`,
    narration: '',
    subtitleText: '',
    visualDescription: '',
    searchQuery: '',
    duration: 5,
    mediaType: 'none',
    motion: 'zoom-in',
    transition: index === 0 ? 'none' : 'fade',
    voiceName: settings?.defaultVoiceName || '',
    voiceRate: settings?.defaultVoiceRate ?? 1.0,
    voicePitch: settings?.defaultVoicePitch ?? 1.0,
  };
}

export function createEmptyProject(
  title = 'Untitled Video',
  settings: StudioSettings = DEFAULT_SETTINGS,
  withStarterScene = true
): Project {
  const now = Date.now();
  return {
    id: uid('proj'),
    title,
    language: settings.defaultLanguage === 'hi' ? 'hi' : 'en',
    aspectRatio: settings.defaultAspectRatio,
    quality: settings.defaultQuality,
    script: '',
    scenes: withStarterScene ? [createEmptyScene(0, settings)] : [],
    subtitles: { ...settings.defaultSubtitles },
    music: {
      volume: 0.22,
      fadeIn: 1,
      fadeOut: 1.5,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function aspectDimensions(ratio: Project['aspectRatio']): { width: number; height: number; css: string } {
  if (ratio === '9:16') return { width: 720, height: 1280, css: 'aspect-[9/16]' };
  if (ratio === '1:1') return { width: 720, height: 720, css: 'aspect-square' };
  return { width: 1280, height: 720, css: 'aspect-video' };
}
