export type NavSection =
  | 'home'
  | 'script'
  | 'ai-video'
  | 'stock'
  | 'voice'
  | 'characters'
  | 'editor'
  | 'projects'
  | 'settings';

export type AspectRatio = '9:16' | '16:9' | '1:1';
export type VideoQuality = '480p' | '720p' | '1080p';
export type ScriptLanguage = 'en' | 'hi' | 'auto';
export type ImageMotion = 'none' | 'zoom-in' | 'zoom-out' | 'pan-right' | 'pan-left';
export type SceneTransition = 'none' | 'fade' | 'slideleft' | 'wipeleft' | 'circleopen';
export type CharacterAnimation = 'none' | 'float' | 'talk' | 'slide';
export type CharacterPosition = 'left' | 'center' | 'right';
export type SubtitlePosition = 'top' | 'center' | 'bottom';

export interface SvgCharacterConfig {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'wavy' | 'bun' | 'spiky';
  shirt: string;
  accent: string;
  glasses: boolean;
  expression: 'smile' | 'warm' | 'excited' | 'calm';
  accessory: 'none' | 'headset' | 'tie' | 'scarf';
  bg: string;
}

export interface CharacterAsset {
  id: string;
  name: string;
  role: string;
  kind: 'svg-2d' | 'image-2d' | 'image-3d' | 'uploaded-image' | 'uploaded-video';
  mediaLabel: string; // Honest label: "Animated 2D SVG", "Static Image", "Uploaded Video"
  imageUrl?: string; // Static path or idb:<uuid>
  svgConfig?: SvgCharacterConfig;
  builtIn?: boolean;
}

export interface StockClip {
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

export interface MusicTrack {
  id: string;
  title: string;
  category: 'Ambient' | 'Corporate' | 'Cinematic' | 'Lo-Fi' | 'Upbeat' | 'Minimal' | 'Uploaded';
  url: string; // /music/*.mp3 or idb:<uuid>
  duration: number;
  bpm: number;
  license: string;
}

export interface SceneCharacterOverlay {
  characterId: string;
  position: CharacterPosition;
  scale: number; // 0.18 - 0.44
  animation: CharacterAnimation;
}

export interface Scene {
  id: string;
  title: string;
  narration: string;
  subtitleText: string;
  visualDescription: string;
  searchQuery: string;
  duration: number; // seconds
  mediaType: 'video' | 'image' | 'none';
  mediaUrl?: string; // /api/stock/proxy?..., /api/media/..., idb:<uuid>, or https://...
  mediaThumb?: string;
  mediaTitle?: string;
  mediaSource?: string;
  mediaAttribution?: string;
  motion: ImageMotion;
  transition: SceneTransition;
  // Voice narration: browser speech (free live preview) + optional real audio (recorded/uploaded)
  voiceName?: string; // device SpeechSynthesis voiceURI/name
  voiceRate: number;
  voicePitch: number;
  audioUrl?: string; // idb:<uuid> or /api/media/... (included in MP4 export!)
  audioLabel?: string;
  audioDuration?: number;
  character?: SceneCharacterOverlay;
  characterImageUrl?: string;
  characterPosition?: CharacterPosition;
  characterScale?: number;
  characterAnimation?: CharacterAnimation;
}

export interface SubtitleStyle {
  enabled: boolean;
  fontSize: number; // 20 - 52
  textColor: string;
  bgColor: string;
  bgOpacity: number; // 0 - 1
  position: SubtitlePosition;
  bold: boolean;
}

export interface ProjectMusic {
  trackId?: string;
  title?: string;
  url?: string;
  volume: number; // 0 - 1
  fadeIn: number;
  fadeOut: number;
}

export interface Project {
  id: string;
  title: string;
  language: 'en' | 'hi';
  aspectRatio: AspectRatio;
  quality: VideoQuality;
  script: string;
  scenes: Scene[];
  subtitles: SubtitleStyle;
  music: ProjectMusic;
  createdAt: number;
  updatedAt: number;
}

export interface StudioSettings {
  defaultLanguage: ScriptLanguage;
  defaultAspectRatio: AspectRatio;
  defaultQuality: VideoQuality;
  defaultVoiceName: string;
  defaultVoiceRate: number;
  defaultVoicePitch: number;
  defaultSubtitles: SubtitleStyle;
  preferredExportEngine: 'auto' | 'server' | 'browser';
}

export interface ServerCapabilities {
  checked: boolean;
  available: boolean;
  ffmpeg: boolean;
  pexelsConfigured: boolean;
}

export interface GeneratedClipItem {
  id: string;
  title: string;
  url: string;
  duration: number;
  aspectRatio: AspectRatio;
  motion: ImageMotion;
  createdAt: number;
}

export interface ExportJobState {
  active: boolean;
  engine: 'server' | 'browser';
  jobId?: string;
  status: 'idle' | 'uploading' | 'queued' | 'processing' | 'done' | 'error' | 'cancelled';
  progress: number;
  stage: string;
  error?: string;
  downloadUrl?: string;
  downloadFilename?: string;
  fileSize?: number;
  duration?: number;
}
