import type { Scene, ScriptLanguage, StudioSettings } from '../types';
import { uid } from './format';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
  'has', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put',
  'say', 'she', 'too', 'use', 'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know',
  'want', 'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long',
  'make', 'many', 'more', 'only', 'over', 'such', 'take', 'than', 'them', 'well', 'were', 'what', 'into',
  'about', 'after', 'also', 'back', 'because', 'could', 'even', 'every', 'first', 'give', 'most', 'only',
  'other', 'right', 'should', 'since', 'still', 'their', 'there', 'these', 'think', 'those', 'through',
  'today', 'under', 'where', 'which', 'while', 'would', 'always', 'never', 'really', 'every', 'single',
  'being', 'makes', 'using', 'across', 'around', 'before', 'between', 'during', 'without', 'within',
]);

// Hindi & Hinglish words mapped to clear English visual search keywords
const HI_TO_EN: Record<string, string> = {
  'सूरज': 'sunrise sun',
  'सूर्य': 'sunrise sun',
  'सुबह': 'morning sunrise',
  'प्रातः': 'morning sunrise',
  'शाम': 'sunset evening',
  'रात': 'night sky stars',
  'चाँद': 'moon night',
  'चंद्रमा': 'moon space',
  'चांद': 'moon night',
  'तारे': 'stars night sky',
  'आकाश': 'sky clouds',
  'आसमान': 'sky clouds',
  'बादल': 'clouds sky',
  'बारिश': 'rain nature',
  'वर्षा': 'rain nature',
  'तूफान': 'storm clouds',
  'हवा': 'wind trees nature',
  'प्रकृति': 'nature landscape',
  'पृथ्वी': 'earth planet space',
  'धरती': 'earth nature landscape',
  'दुनिया': 'earth globe world',
  'संसार': 'earth world',
  'अंतरिक्ष': 'space universe',
  'ब्रह्मांड': 'galaxy space',
  'ग्रह': 'planet space',
  'रॉकेट': 'rocket launch space',
  'पहाड़': 'mountain landscape',
  'पर्वत': 'mountain landscape',
  'जंगल': 'forest trees',
  'पेड़': 'trees forest',
  'फूल': 'flowers garden',
  'नदी': 'river water',
  'समुद्र': 'ocean waves',
  'सागर': 'ocean sea',
  'झील': 'lake water',
  'झरना': 'waterfall nature',
  'पानी': 'water nature',
  'आग': 'fire flame',
  'बर्फ': 'snow winter',
  'रेगिस्तान': 'desert sand',
  'खेत': 'farm agriculture',
  'किसान': 'farmer agriculture',
  'गांव': 'village countryside',
  'गाँव': 'village countryside',
  'शहर': 'city skyline',
  'सड़क': 'road highway',
  'ट्रैफिक': 'city traffic',
  'गाड़ी': 'car driving',
  'कार': 'car driving',
  'ट्रेन': 'train railway',
  'हवाई': 'airplane flight',
  'भारत': 'india architecture',
  'मंदिर': 'temple architecture',
  'त्योहार': 'festival lights',
  'दीवाली': 'diwali lights',
  'घर': 'home interior',
  'परिवार': 'family people',
  'बच्चे': 'children playing',
  'दोस्त': 'friends people',
  'इंसान': 'people walking',
  'लोग': 'crowd people',
  'जीवन': 'life nature',
  'जिंदगी': 'life journey',
  'शुरुआत': 'sunrise road journey',
  'सफर': 'travel road',
  'यात्रा': 'travel journey',
  'रास्ता': 'path road',
  'मंजिल': 'mountain peak',
  'सफलता': 'success celebration',
  'लक्ष्य': 'goal notebook writing',
  'सपने': 'clouds sky dreaming',
  'मेहनत': 'working office study',
  'आदतें': 'morning coffee notebook',
  'आदत': 'notebook writing',
  'किताब': 'book reading',
  'पुस्तक': 'book library',
  'पढ़ना': 'reading book study',
  'पढ़ाई': 'student studying',
  'स्कूल': 'school classroom',
  'शिक्षा': 'education classroom',
  'शिक्षक': 'teacher classroom',
  'छात्र': 'student learning',
  'लिखना': 'writing notebook',
  'विज्ञान': 'science laboratory',
  'तकनीक': 'technology computer',
  'कंप्यूटर': 'computer coding',
  'मोबाइल': 'smartphone technology',
  'फोन': 'smartphone',
  'इंटरनेट': 'technology network',
  'रोबोट': 'robot technology',
  'स्वास्थ्य': 'fitness healthy lifestyle',
  'सेहत': 'health fitness',
  'शरीर': 'exercise fitness',
  'योग': 'yoga meditation',
  'व्यायाम': 'exercise workout',
  'टहलना': 'walking park morning',
  'दौड़ना': 'running fitness',
  'ऊर्जा': 'sunlight energy',
  'ध्यान': 'meditation calm',
  'शांत': 'calm lake nature',
  'मन': 'calm meditation',
  'खुशी': 'happy smiling',
  'भोजन': 'food cooking',
  'खाना': 'food meal',
  'चाय': 'tea cup morning',
  'कॉफी': 'coffee cup',
  'फल': 'fresh fruit',
  'पैसा': 'money finance',
  'धन': 'finance coins',
  'व्यापार': 'business office',
  'नौकरी': 'office laptop',
  'काम': 'office working',
  'समय': 'clock time',
  'भविष्य': 'futuristic city sunrise',
  'इतिहास': 'historic architecture',
  'संगीत': 'music instrument',
  'कला': 'art painting',
  'खेल': 'sports stadium',
  'क्रिकेट': 'cricket stadium',
  'पक्षी': 'birds flying',
  'चिड़िया': 'bird nature',
  'जानवर': 'wildlife animal',
  'शेर': 'lion wildlife',
  'हाथी': 'elephant wildlife',
  'कहानी': 'book candle storytelling',
  'रहस्य': 'misty forest galaxy',
  'प्रकाश': 'sunlight glowing light',
  'रोशनी': 'lights glowing',
  'अंधेरा': 'night dark sky',
  'डॉक्टर': 'doctor hospital',
  'अस्पताल': 'hospital medical',
  // Hinglish
  'subah': 'morning sunrise',
  'suraj': 'sunrise sun',
  'shaam': 'sunset evening',
  'raat': 'night sky stars',
  'chand': 'moon night',
  'taare': 'stars sky',
  'aasman': 'sky clouds',
  'baadal': 'clouds sky',
  'baarish': 'rain nature',
  'pahad': 'mountain landscape',
  'samundar': 'ocean waves',
  'nadi': 'river water',
  'jungle': 'forest trees',
  'shehar': 'city skyline',
  'gaon': 'village countryside',
  'kitab': 'book reading',
  'padhai': 'student study',
  'safalta': 'success mountain sunrise',
  'duniya': 'earth world',
  'dharti': 'earth nature',
  'antariksh': 'space universe',
  'paani': 'water nature',
  'khana': 'food cooking',
  'chai': 'tea cup',
  'paise': 'money finance',
  'kaam': 'office working',
  'samay': 'clock time',
  'bharat': 'india architecture',
  'yaatra': 'travel road',
  'safar': 'travel journey',
  'kahani': 'book storytelling',
};

const TOPIC_BOOST: Array<[RegExp, string]> = [
  [/\b(sun|sunrise|morning|dawn|sunlight|daybreak)\b/i, 'sunrise landscape'],
  [/\b(sunset|evening|dusk|twilight)\b/i, 'sunset sky'],
  [/\b(ocean|sea|wave|waves|beach|coast|marine)\b/i, 'ocean waves'],
  [/\b(mountain|peak|hill|valley|summit|alps)\b/i, 'mountain landscape'],
  [/\b(forest|tree|trees|wood|jungle|leaf|leaves)\b/i, 'forest trees'],
  [/\b(cloud|clouds|sky|atmosphere|weather|storm)\b/i, 'clouds timelapse'],
  [/\b(rain|river|waterfall|lake|freshwater|water)\b/i, 'river waterfall'],
  [/\b(earth|planet|globe|world|continent)\b/i, 'earth from space'],
  [/\b(space|rocket|launch|astronaut|orbit|satellite|station|cosmos|universe|galaxy|mars|moon|star|stars)\b/i, 'space rocket nasa'],
  [/\b(city|urban|skyline|building|street|traffic|downtown|metropolis)\b/i, 'city skyline'],
  [/\b(farm|agriculture|crop|harvest|field|soil)\b/i, 'farm agriculture'],
  [/\b(technology|computer|code|coding|software|digital|ai|robot|internet|data|cyber|phone|smartphone)\b/i, 'technology computer'],
  [/\b(science|lab|laboratory|research|experiment|microscope|discovery)\b/i, 'science laboratory'],
  [/\b(book|read|reading|library|study|student|school|learn|education|teacher|notebook|write)\b/i, 'library books reading'],
  [/\b(business|office|meeting|team|work|startup|finance|money|economy|growth)\b/i, 'office business'],
  [/\b(fitness|workout|exercise|yoga|run|running|health|gym|meditation|walk)\b/i, 'yoga nature walking'],
  [/\b(food|cook|cooking|kitchen|coffee|tea|meal|fruit|recipe)\b/i, 'cooking food'],
  [/\b(train|railway|car|drive|road|highway|airplane|flight|travel|journey)\b/i, 'train travel road'],
  [/\b(nature|wildlife|bird|animal|flower|garden|green|future|clean|climate|energy|solar)\b/i, 'nature greenery'],
  [/\b(fire|volcano|lightning|thunder|energy)\b/i, 'lightning fire'],
  [/\b(music|piano|guitar|concert|art|paint|dance|festival)\b/i, 'music concert'],
];

const FALLBACK_QUERIES = [
  'earth timelapse',
  'clouds sky',
  'ocean waves',
  'mountain nature',
  'forest sunlight',
  'city skyline',
  'stars night sky',
  'river water',
];

export function detectLanguage(text: string): 'hi' | 'en' {
  const devanagariMatches = text.match(/[\u0900-\u097F]/g);
  if (devanagariMatches && devanagariMatches.length >= 3) return 'hi';
  return 'en';
}

function splitIntoSentences(raw: string): string[] {
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const blocks = cleaned
    .split(/\n{1,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const sentences: string[] = [];
  for (const block of blocks) {
    // Split on English punctuation or Hindi purna viram (।)
    const parts = block
      .split(/(?<=[.!?।])\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    sentences.push(...parts);
  }
  return sentences;
}

export function extractSearchQuery(sentence: string, sceneIndex: number): { primary: string; fallback: string; keywords: string[] } {
  const keywords: string[] = [];

  // 1. Check Hindi / Hinglish mapping
  const tokens = sentence
    .replace(/[.,!?;:"'()[\]{}।\-—–]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (HI_TO_EN[tok]) {
      keywords.push(...HI_TO_EN[tok].split(' '));
    } else if (HI_TO_EN[lower]) {
      keywords.push(...HI_TO_EN[lower].split(' '));
    } else {
      // Partial stem match for inflected Hindi words (e.g., चमकते, पहाड़ों)
      for (const [hiKey, enVal] of Object.entries(HI_TO_EN)) {
        if (hiKey.length >= 3 && tok.startsWith(hiKey)) {
          keywords.push(...enVal.split(' '));
          break;
        }
      }
    }
  }

  // 2. Check English topic patterns
  const englishBoosts: string[] = [];
  for (const [regex, phrase] of TOPIC_BOOST) {
    if (regex.test(sentence)) {
      englishBoosts.push(phrase);
    }
  }

  // 3. Extract raw meaningful English nouns/verbs
  for (const tok of tokens) {
    const clean = tok.toLowerCase().replace(/[^a-z]/g, '');
    if (clean.length >= 4 && !STOP_WORDS.has(clean)) {
      keywords.push(clean);
    }
  }

  const deduped = Array.from(new Set(keywords)).slice(0, 5);
  let primary = '';
  if (englishBoosts.length > 0) {
    primary = englishBoosts[0];
  } else if (deduped.length >= 2) {
    primary = `${deduped[0]} ${deduped[1]}`;
  } else if (deduped.length === 1) {
    primary = deduped[0];
  } else {
    primary = FALLBACK_QUERIES[sceneIndex % FALLBACK_QUERIES.length];
  }

  const fallback =
    englishBoosts[1] ||
    (deduped.length >= 3 ? `${deduped[2]}` : FALLBACK_QUERIES[(sceneIndex + 3) % FALLBACK_QUERIES.length]);

  return { primary, fallback, keywords: deduped };
}

function buildVisualDescription(query: string, keywords: string[], index: number, total: number): string {
  const shotLead =
    index === 0
      ? 'Opening wide shot'
      : index === total - 1
      ? 'Closing visual'
      : index % 2 === 1
      ? 'Mid-sequence clip'
      : 'Supporting B-roll';

  const focus = keywords.length > 0 ? keywords.slice(0, 3).join(', ') : query;
  const camera =
    index % 3 === 0 ? 'slow steady movement' : index % 3 === 1 ? 'natural lighting and clean framing' : 'gentle horizontal or zoom motion';

  return `${shotLead} depicting ${focus}, with ${camera}.`;
}

function buildSceneTitle(sentence: string, index: number, total: number, query: string): string {
  if (index === 0) return 'Opening Hook';
  if (index === total - 1 && total > 2) return 'Closing Takeaway';
  const clean = query
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  if (clean) return `Scene ${index + 1} — ${clean}`;
  const snippet = sentence.split(/\s+/).slice(0, 3).join(' ');
  return snippet.length > 26 ? `${snippet.slice(0, 26)}…` : snippet;
}

export function estimateDurationSeconds(text: string, lang: 'hi' | 'en', rate = 1): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wps = (lang === 'hi' ? 2.2 : 2.5) * Math.max(0.6, Math.min(1.6, rate));
  const raw = words / wps + 0.9;
  return Math.max(3, Math.min(18, Math.round(raw * 2) / 2));
}

export type PacingMode = 'punchy' | 'balanced' | 'detailed';

export function generateScenesFromScript(
  rawScript: string,
  languageChoice: ScriptLanguage,
  pacing: PacingMode,
  settings: StudioSettings,
  voiceName?: string
): { scenes: Scene[]; detectedLanguage: 'hi' | 'en'; fallbackQueries: Record<string, string> } {
  const detectedLanguage: 'hi' | 'en' =
    languageChoice === 'auto' ? detectLanguage(rawScript) : languageChoice;

  const rawSentences = splitIntoSentences(rawScript);
  if (rawSentences.length === 0) {
    return { scenes: [], detectedLanguage, fallbackQueries: {} };
  }

  const maxWords = pacing === 'punchy' ? 14 : pacing === 'detailed' ? 30 : 22;
  const grouped: string[] = [];

  for (const sentence of rawSentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    if (words.length > maxWords * 1.4) {
      // Break overly long sentences into balanced chunks on commas or word count
      const clauses = sentence.split(/(?<=[,;])\s+/).filter(Boolean);
      let buf = '';
      for (const cl of clauses) {
        const next = buf ? `${buf} ${cl}` : cl;
        if (next.split(/\s+/).length > maxWords && buf) {
          grouped.push(buf.trim());
          buf = cl;
        } else {
          buf = next;
        }
      }
      if (buf.trim()) grouped.push(buf.trim());
    } else if (
      grouped.length > 0 &&
      grouped[grouped.length - 1].split(/\s+/).length + words.length <= (pacing === 'punchy' ? 10 : pacing === 'detailed' ? 24 : 15)
    ) {
      // Combine very short adjacent fragments
      grouped[grouped.length - 1] = `${grouped[grouped.length - 1]} ${sentence}`;
    } else {
      grouped.push(sentence);
    }
  }

  const finalChunks = grouped.slice(0, 24);
  const usedQueries = new Set<string>();
  const fallbackQueries: Record<string, string> = {};

  const scenes: Scene[] = finalChunks.map((chunk, idx) => {
    const { primary, fallback, keywords } = extractSearchQuery(chunk, idx);
    let query = primary;
    if (usedQueries.has(query.toLowerCase())) {
      query = !usedQueries.has(fallback.toLowerCase())
        ? fallback
        : FALLBACK_QUERIES[(idx + usedQueries.size) % FALLBACK_QUERIES.length];
    }
    usedQueries.add(query.toLowerCase());

    const id = uid('sc');
    fallbackQueries[id] = fallback;

    return {
      id,
      title: buildSceneTitle(chunk, idx, finalChunks.length, query),
      narration: chunk,
      subtitleText: chunk,
      visualDescription: buildVisualDescription(query, keywords, idx, finalChunks.length),
      searchQuery: query,
      duration: estimateDurationSeconds(chunk, detectedLanguage, settings.defaultVoiceRate),
      mediaType: 'none',
      motion: idx % 2 === 0 ? 'zoom-in' : 'pan-right',
      transition: idx === 0 ? 'none' : 'fade',
      voiceName: voiceName ?? settings.defaultVoiceName ?? '',
      voiceRate: settings.defaultVoiceRate ?? 1.0,
      voicePitch: settings.defaultVoicePitch ?? 1.0,
    };
  });

  return { scenes, detectedLanguage, fallbackQueries };
}
