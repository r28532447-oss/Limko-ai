export interface BrowserVoiceInfo {
  id: string;
  name: string;
  voiceURI: string;
  lang: string;
  isHindi: boolean;
  isEnglish: boolean;
  genderHint: 'Female' | 'Male' | 'Device';
  localService: boolean;
}

const FEMALE_HINTS = [
  'female', 'woman', 'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'zira', 'hazel',
  'aria', 'jenny', 'sonia', 'sara', 'swara', 'neerja', 'heera', 'kalpana', 'lekha', 'kavya', 'ananya',
  'nicky', 'allison', 'ava', 'susan', 'catherine', 'martha', 'veena', 'aditi', 'raveena', 'priya',
  'google uk english female', 'google हिन्दी',
];

const MALE_HINTS = [
  'male', 'man', 'alex', 'daniel', 'fred', 'oliver', 'arthur', 'david', 'mark', 'george', 'guy',
  'ryan', 'madhur', 'prabhat', 'ravi', 'hemant', 'rishi', 'aaron', 'tom', 'lee', 'gordon',
  'google uk english male', 'christopher', 'eric', 'roger',
];

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function guessGender(name: string): 'Female' | 'Male' | 'Device' {
  const lower = name.toLowerCase();
  if (FEMALE_HINTS.some((h) => lower.includes(h))) return 'Female';
  if (MALE_HINTS.some((h) => lower.includes(h))) return 'Male';
  return 'Device';
}

export function getBrowserVoices(): BrowserVoiceInfo[] {
  if (!isSpeechSupported()) return [];
  const raw = window.speechSynthesis.getVoices();
  const seenNameLang = new Set<string>();
  const seenNameUri = new Set<string>();
  const usedIds = new Map<string, number>();
  const list: BrowserVoiceInfo[] = [];

  for (const v of raw) {
    const normName = (v.name || '').trim().toLowerCase();
    const normLang = (v.lang || '').trim().replace(/_/g, '-').toLowerCase();
    const normUri = (v.voiceURI || '').trim().toLowerCase();
    const nameLangKey = `${normName}|${normLang}`;
    const nameUriKey = `${normName}|${normUri}`;
    if (seenNameLang.has(nameLangKey) || seenNameUri.has(nameUriKey)) continue;
    seenNameLang.add(nameLangKey);
    seenNameUri.add(nameUriKey);

    const baseId = `${v.voiceURI || v.name || 'voice'}::${normLang}`;
    const count = usedIds.get(baseId) ?? 0;
    usedIds.set(baseId, count + 1);
    const id = count === 0 ? baseId : `${baseId}#${count}`;

    const isHindi = normLang.startsWith('hi') || normName.includes('hindi') || (v.name || '').includes('हिन्दी');
    const isEnglish = normLang.startsWith('en');
    list.push({
      id,
      name: v.name,
      voiceURI: v.voiceURI,
      lang: v.lang,
      isHindi,
      isEnglish,
      genderHint: guessGender(v.name),
      localService: v.localService,
    });
  }

  return list.sort((a, b) => {
    const score = (v: BrowserVoiceInfo) => (v.isHindi ? 2 : v.isEnglish ? 1 : 0);
    if (score(b) !== score(a)) return score(b) - score(a);
    return a.name.localeCompare(b.name);
  });
}

export function subscribeVoices(callback: (voices: BrowserVoiceInfo[]) => void): () => void {
  if (!isSpeechSupported()) {
    callback([]);
    return () => undefined;
  }
  const emit = () => callback(getBrowserVoices());
  emit();
  window.speechSynthesis.addEventListener?.('voiceschanged', emit);
  const timer = window.setTimeout(emit, 350);
  return () => {
    window.clearTimeout(timer);
    window.speechSynthesis.removeEventListener?.('voiceschanged', emit);
  };
}

export function stopSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function pickBestVoice(language: 'hi' | 'en', preferredName?: string): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName || v.voiceURI === preferredName);
    if (exact) return exact;
  }
  if (language === 'hi') {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'hi-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-us' && /google|samantha|aria|jenny|natural/i.test(v.name)) ||
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    voices[0] ||
    null
  );
}

export function speakText(options: {
  text: string;
  language: 'hi' | 'en';
  voiceName?: string;
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}): void {
  if (!isSpeechSupported()) {
    options.onError?.('Browser SpeechSynthesis is not supported on this device.');
    return;
  }
  const clean = options.text.trim();
  if (!clean) {
    options.onEnd?.();
    return;
  }
  stopSpeech();
  const utter = new SpeechSynthesisUtterance(clean);
  const voice = pickBestVoice(options.language, options.voiceName);
  if (voice) {
    utter.voice = voice;
    utter.lang = voice.lang;
  } else {
    utter.lang = options.language === 'hi' ? 'hi-IN' : 'en-US';
  }
  utter.rate = Math.max(0.5, Math.min(2.0, options.rate ?? 1));
  utter.pitch = Math.max(0.5, Math.min(2.0, options.pitch ?? 1));
  utter.onstart = () => options.onStart?.();
  utter.onend = () => options.onEnd?.();
  utter.onerror = (ev) => {
    if (ev.error === 'interrupted' || ev.error === 'canceled') return;
    options.onError?.(`Speech playback error: ${ev.error}`);
  };
  window.speechSynthesis.speak(utter);
}
