import type { CharacterAsset, MusicTrack, SvgCharacterConfig } from '../types';

export const APP_ICON_URL = '/src/assets/images/limko_app_icon_1797510267993.jpg';

export const BUILTIN_MUSIC: MusicTrack[] = [
  {
    id: 'bgm-ambient',
    title: 'Ambient Horizon',
    category: 'Ambient',
    url: '/music/ambient_horizon.mp3',
    duration: 16,
    bpm: 72,
    license: 'Built-in Royalty-Free (CC0)',
  },
  {
    id: 'bgm-corporate',
    title: 'Corporate Pulse',
    category: 'Corporate',
    url: '/music/corporate_pulse.mp3',
    duration: 16,
    bpm: 104,
    license: 'Built-in Royalty-Free (CC0)',
  },
  {
    id: 'bgm-cinematic',
    title: 'Cinematic Drift',
    category: 'Cinematic',
    url: '/music/cinematic_drift.mp3',
    duration: 16,
    bpm: 68,
    license: 'Built-in Royalty-Free (CC0)',
  },
  {
    id: 'bgm-lofi',
    title: 'Lo-Fi Study',
    category: 'Lo-Fi',
    url: '/music/lofi_study.mp3',
    duration: 16,
    bpm: 82,
    license: 'Built-in Royalty-Free (CC0)',
  },
  {
    id: 'bgm-upbeat',
    title: 'Upbeat Spark',
    category: 'Upbeat',
    url: '/music/upbeat_spark.mp3',
    duration: 16,
    bpm: 118,
    license: 'Built-in Royalty-Free (CC0)',
  },
  {
    id: 'bgm-minimal',
    title: 'Minimal Warmth',
    category: 'Minimal',
    url: '/music/minimal_warmth.mp3',
    duration: 16,
    bpm: 76,
    license: 'Built-in Royalty-Free (CC0)',
  },
];

export const BUILTIN_CHARACTERS: CharacterAsset[] = [
  {
    id: 'svg-aarav',
    name: 'Aarav',
    role: 'Explainer Host',
    kind: 'svg-2d',
    mediaLabel: 'Animated 2D Cartoon',
    builtIn: true,
    svgConfig: {
      skin: '#E0AC82',
      hair: '#1E1B2E',
      hairStyle: 'short',
      shirt: '#4F46E5',
      accent: '#C4B5FD',
      glasses: true,
      expression: 'smile',
      accessory: 'none',
      bg: '#161B29',
    },
  },
  {
    id: 'svg-diya',
    name: 'Diya',
    role: 'Storyteller',
    kind: 'svg-2d',
    mediaLabel: 'Animated 2D Cartoon',
    builtIn: true,
    svgConfig: {
      skin: '#D69A6C',
      hair: '#181424',
      hairStyle: 'wavy',
      shirt: '#7C3AED',
      accent: '#FDE68A',
      glasses: false,
      expression: 'warm',
      accessory: 'scarf',
      bg: '#161B29',
    },
  },
  {
    id: 'svg-leo',
    name: 'Leo',
    role: 'Creator & Gamer',
    kind: 'svg-2d',
    mediaLabel: 'Animated 2D Cartoon',
    builtIn: true,
    svgConfig: {
      skin: '#F0C5A5',
      hair: '#3B2820',
      hairStyle: 'spiky',
      shirt: '#2563EB',
      accent: '#93C5FD',
      glasses: false,
      expression: 'excited',
      accessory: 'headset',
      bg: '#161B29',
    },
  },
  {
    id: 'svg-maya',
    name: 'Maya',
    role: 'News & Briefing',
    kind: 'svg-2d',
    mediaLabel: 'Animated 2D Cartoon',
    builtIn: true,
    svgConfig: {
      skin: '#B97A50',
      hair: '#14121D',
      hairStyle: 'bun',
      shirt: '#0F766E',
      accent: '#99F6E4',
      glasses: true,
      expression: 'calm',
      accessory: 'tie',
      bg: '#161B29',
    },
  },
  {
    id: 'img-meera',
    name: 'Meera',
    role: '2D Illustrated Narrator',
    kind: 'image-2d',
    mediaLabel: 'Static Image',
    imageUrl: '/src/assets/images/char_2d_narrator_f_1797510271378.jpg',
    builtIn: true,
  },
  {
    id: 'img-kabir',
    name: 'Kabir',
    role: '2D Tech Mentor',
    kind: 'image-2d',
    mediaLabel: 'Static Image',
    imageUrl: '/src/assets/images/char_2d_mentor_m_1797510270020.jpg',
    builtIn: true,
  },
  {
    id: 'img-ananya',
    name: 'Ananya',
    role: '3D Studio Presenter',
    kind: 'image-3d',
    mediaLabel: 'Static Image',
    imageUrl: '/src/assets/images/char_3d_host_f_1797510268230.jpg',
    builtIn: true,
  },
  {
    id: 'img-rohan',
    name: 'Rohan',
    role: '3D Educator',
    kind: 'image-3d',
    mediaLabel: 'Static Image',
    imageUrl: '/src/assets/images/char_3d_host_m_1797510270012.jpg',
    builtIn: true,
  },
];

export const DEFAULT_CUSTOM_SVG: SvgCharacterConfig = {
  skin: '#E0AC82',
  hair: '#1E1B2E',
  hairStyle: 'short',
  shirt: '#6D28D9',
  accent: '#93C5FD',
  glasses: false,
  expression: 'smile',
  accessory: 'none',
  bg: '#161B29',
};

export const SAMPLE_SCRIPTS = [
  {
    id: 'en-earth',
    label: 'English — Our Living Planet',
    language: 'en' as const,
    text: `Every single morning, sunlight warms our planet Earth from space.
Deep blue oceans cover more than seventy percent of the world and shape our weather.
Above the mountains and forests, drifting clouds carry fresh rain to rivers and farms.
When we protect nature today, we build a brighter, cleaner future for every generation.`,
  },
  {
    id: 'hi-morning',
    label: 'Hindi — सुबह की अच्छी आदतें',
    language: 'hi' as const,
    text: `हर सुबह जब सूरज उगता है, तो हमारे पास एक नई शुरुआत करने का मौका होता है।
सुबह जल्दी उठकर ताज़ी हवा में थोड़ा टहलना और योग करना शरीर को ऊर्जा देता है।
एक शांत जगह पर बैठकर किताब पढ़ना और आज के लक्ष्य लिखना मन को एकाग्र रखता है।
छोटी-छोटी अच्छी आदतें ही हर दिन हमें बड़ी सफलता के करीब ले जाती हैं।`,
  },
  {
    id: 'en-space',
    label: 'English — Journey Into Space',
    language: 'en' as const,
    text: `Humans have always looked up at the night sky and wondered what lies beyond the stars.
Powerful rockets launch scientists and satellites high above the atmosphere into orbit.
From the space station, astronauts watch glowing sunrises and swirling storms across Earth.
Every discovery in space science inspires new technology right here at home.`,
  },
  {
    id: 'hi-space',
    label: 'Hindi — अंतरिक्ष की रोचक यात्रा',
    language: 'hi' as const,
    text: `रात के खुले आकाश में चमकते तारे हमेशा से इंसान को आकर्षित करते रहे हैं।
आज शक्तिशाली रॉकेट की मदद से हम पृथ्वी की कक्षा और चंद्रमा तक पहुंच चुके हैं।
अंतरिक्ष से हमारी धरती एक सुंदर नीले ग्रह की तरह दिखाई देती है।
विज्ञान और नई तकनीक आने वाले समय में ब्रह्मांड के और भी रहस्य खोलेगी।`,
  },
];

export const VOICE_STYLE_PRESETS = [
  { id: 'story', label: 'Storytelling', rate: 0.94, pitch: 1.02 },
  { id: 'news', label: 'News Presenter', rate: 1.06, pitch: 0.98 },
  { id: 'doc', label: 'Documentary', rate: 0.88, pitch: 0.92 },
  { id: 'edu', label: 'Educational', rate: 0.96, pitch: 1.0 },
  { id: 'pro', label: 'Professional', rate: 1.0, pitch: 1.0 },
];
