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
  'dosti': 'friends smiling outdoor',
  'pyaar': 'couple sunset nature',
  'himmat': 'mountain climber sunrise',
  'jeet': 'celebration trophy sunlight',
  'mehnat': 'working desk laptop',
  'zindagi': 'walking nature sunlight',
  'parivar': 'happy family park',
  'bachpan': 'children playing garden',
  'muskaan': 'happy smiling portrait',
  'shanti': 'peaceful lake temple',
  'desh': 'india monument flag',
  'bazaar': 'colorful market street',
  'gaana': 'music guitar acoustic',
  'प्यार': 'warm sunset nature',
  'मित्र': 'friends outdoor happy',
  'माँ': 'mother child warm',
  'पिता': 'father child walking',
  'देश': 'india heritage monument',
  'शांति': 'peaceful lake morning',
  'हिम्मत': 'mountain peak climber',
  'जीत': 'victory celebration sunrise',
  'दिल': 'warm light heart',
  'मुस्कान': 'happy smiling person',
  'बचपन': 'children playing park',
  'बाजार': 'colorful street market',
  'हिमालय': 'himalaya snow mountains',
  'गंगा': 'river ghat sunrise india',
  'ताजमहल': 'taj mahal india',
  'सोच': 'person looking window',
  'विचार': 'notebook coffee writing',
  'सीख': 'student reading library',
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

export const FALLBACK_QUERIES = [
  'golden sunrise landscape',
  'ocean waves coast',
  'peaceful forest trail',
  'mountain valley mist',
  'city street twilight',
  'coffee cup morning',
  'open book wooden desk',
  'night sky stars',
  'flowing river rocks',
  'blooming garden flowers',
  'modern workspace laptop',
  'raindrops window glass',
  'clouds aerial sky',
  'sunset beach horizon',
  'winding highway travel',
  'autumn trees park',
  'library shelves books',
  'yoga sunrise outdoor',
  'fresh vegetables kitchen',
  'india heritage architecture',
  'warm lanterns evening',
  'green tea plantation',
  'runner morning park',
  'campfire warm night',
  'sailing boat lake',
  'bicycle quiet road',
  'waterfall green jungle',
  'snowy mountain peak',
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function detectLanguage(text: string): 'hi' | 'en' {
  const devanagariMatches = text.match(/[\u0900-\u097F]/g);
  if (devanagariMatches && devanagariMatches.length >= 3) return 'hi';
  return 'en';
}

export type IdeaTone = 'motivational' | 'educational' | 'storytelling' | 'facts';

export function buildScriptFromIdea(
  rawIdea: string,
  languageChoice: ScriptLanguage,
  tone: IdeaTone,
  sceneCount: 4 | 6 | 8
): string {
  const topic = rawIdea.trim().replace(/[.!?।]+$/, '');
  if (!topic) return '';
  const isHindi =
    languageChoice === 'hi' ||
    (languageChoice === 'auto' &&
      (detectLanguage(topic) === 'hi' ||
        /\b(kaise|kya|kyun|ke|ki|ka|aur|mein|fayde|kahani|safalta|subah|zindagi|sehat|padhai|tips|bare)\b/i.test(topic)));

  const hiDecks: Record<IdeaTone, string[]> = {
    motivational: [
      `क्या आपने कभी सोचा है कि ${topic} आपकी ज़िंदगी कैसे बदल सकता है?`,
      `हर बड़ी शुरुआत एक छोटे और सही कदम से होती है।`,
      `जब आप रोज़ाना थोड़ा समय ${topic} को देते हैं, तो आत्मविश्वास अपने आप बढ़ता है।`,
      `रास्ते में रुकावटें आएंगी, लेकिन लगातार मेहनत आपको आगे बढ़ाती रहती है।`,
      `सफल लोग सही मौके का इंतज़ार नहीं करते, वे आज से ही अपनी आदतें बदलते हैं।`,
      `शांत मन और स्पष्ट लक्ष्य के साथ हर मुश्किल आसान लगने लगती है।`,
      `अपनी छोटी-छोटी जीत का जश्न मनाएं और रोज़ खुद को पहले से बेहतर बनाएं।`,
      `आज ही ${topic} की पहली शुरुआत करें — आपका बेहतर कल यहीं से शुरू होता है।`,
    ],
    educational: [
      `आज के इस वीडियो में हम आसान भाषा में समझेंगे — ${topic}।`,
      `सबसे पहले जानते हैं कि ${topic} आज के समय में इतना ज़रूरी क्यों है।`,
      `पहला मुख्य बिंदु: इसकी सही बुनियाद और शुरुआत को अच्छे से समझना ज़रूरी है।`,
      `दूसरा मुख्य बिंदु: नियमित अभ्यास और सही योजना से बेहतर नतीजे मिलते हैं।`,
      `तीसरा मुख्य बिंदु: आम गलतियों से बचें और हमेशा छोटे व्यावहारिक कदम उठाएं।`,
      `आप इसे अपने रोज़मर्रा के काम, पढ़ाई और जीवन में आसानी से लागू कर सकते हैं।`,
      `सही जानकारी और लगातार सीखने की आदत आपको दूसरों से हमेशा आगे रखती है।`,
      `उम्मीद है आपको ${topic} पर यह जानकारी पसंद आई होगी — इसे अपने दोस्तों के साथ ज़रूर शेयर करें।`,
    ],
    storytelling: [
      `सुबह की हल्की रोशनी के साथ शुरू होती है एक खास कहानी — ${topic}।`,
      `शुरुआत में यह सफर बिल्कुल सामान्य लग रहा था, मानो कुछ नया होने वाला ही न हो।`,
      `तभी एक छोटे से पल ने सब कुछ देखने का नज़रिया बदल दिया।`,
      `सीखने, समझने और आगे बढ़ने की चाह ने मन में नई ऊर्जा भर दी।`,
      `चुनौतियाँ भी आईं और कई बार रास्ता धुंधला लगा, लेकिन कदम नहीं रुके।`,
      `धीरे-धीरे वही छोटे प्रयास एक खूबसूरत बदलाव में बदलने लगे।`,
      `आज पीछे मुड़कर देखने पर हर अनुभव एक अनमोल सबक लगता है।`,
      `याद रखिए, ${topic} से जुड़ी हर कहानी हमें एक नई उम्मीद और प्रेरणा देती है।`,
    ],
    facts: [
      `${topic} के बारे में ये दिलचस्प बातें जानकर आप हैरान रह जाएंगे।`,
      `पहला तथ्य: ज़्यादातर लोग इसकी असली अहमियत को नज़रअंदाज़ कर देते हैं।`,
      `दूसरा तथ्य: छोटे बदलाव लंबे समय में बहुत बड़ा असर दिखाते हैं।`,
      `तीसरा तथ्य: विज्ञान और अनुभव दोनों इसकी सकारात्मक भूमिका की पुष्टि करते हैं।`,
      `चौथा तथ्य: सही समय और नियमितता से इसके फायदे कई गुना बढ़ जाते हैं।`,
      `पाँचवाँ तथ्य: दुनिया भर के लोग हर दिन इसे नए तरीकों से अपना रहे हैं।`,
      `सबसे खास बात यह है कि इसके लिए किसी बड़े खर्च नहीं, बस सही शुरुआत की ज़रूरत है।`,
      `इनमें से कौन-सा तथ्य आपको सबसे ज़्यादा पसंद आया? नीचे कमेंट में ज़रूर बताएं।`,
    ],
  };

  const enDecks: Record<IdeaTone, string[]> = {
    motivational: [
      `Have you ever wondered how ${topic} can quietly transform your entire day?`,
      `Every meaningful journey begins with one focused, consistent step forward.`,
      `When you give a few minutes each day to ${topic}, momentum builds naturally.`,
      `Setbacks and distractions will appear, yet steady effort keeps you moving ahead.`,
      `You do not need perfection to start — clarity and patience matter far more.`,
      `A calm mind, clear goals, and simple daily habits turn ambition into results.`,
      `Notice your small wins along the way and keep raising your standard gently.`,
      `Take your first step toward ${topic} today, and watch how far consistency carries you.`,
    ],
    educational: [
      `In this quick guide, let us break down ${topic} in clear, simple steps.`,
      `First, consider why ${topic} matters so much in everyday life right now.`,
      `Step one: focus on the core fundamentals before worrying about advanced details.`,
      `Step two: apply what you learn with a simple routine you can actually maintain.`,
      `Step three: avoid the most common mistake of rushing without reviewing progress.`,
      `Small, practical adjustments often deliver the strongest results over time.`,
      `Combine good curiosity with steady practice to build lasting confidence.`,
      `Save this video for later and share it with someone exploring ${topic} today.`,
    ],
    storytelling: [
      `Every great change begins quietly — just like the story of ${topic}.`,
      `At sunrise, things looked completely ordinary, with no hint of what was ahead.`,
      `Then one simple question sparked a fresh way of looking at the world.`,
      `With curiosity and courage, a brand-new chapter began to unfold step by step.`,
      `There were uncertain moments along the road, yet persistence lit the path.`,
      `Over time, tiny daily choices combined into something truly remarkable.`,
      `Looking back, every challenge became part of the wisdom gained on the journey.`,
      `That is the lasting lesson behind ${topic} — stay curious and keep moving forward.`,
    ],
    facts: [
      `Here are fascinating insights about ${topic} you might not know yet.`,
      `First, most people underestimate how strongly ${topic} shapes everyday outcomes.`,
      `Second, small consistent improvements compound far faster than rare big bursts.`,
      `Third, observing nature, history, and science reveals surprising patterns behind it.`,
      `Fourth, timing and environment play a huge role in making progress effortless.`,
      `Fifth, people around the world are finding creative new ways to explore it daily.`,
      `Best of all, getting started requires curiosity rather than expensive tools.`,
      `Which insight about ${topic} surprised you the most? Follow for more quick videos.`,
    ],
  };

  const deck = isHindi ? hiDecks[tone] : enDecks[tone];
  if (sceneCount === 4) {
    return [deck[0], deck[2], deck[5], deck[7]].join('\n');
  }
  if (sceneCount === 6) {
    return [deck[0], deck[1], deck[2], deck[4], deck[6], deck[7]].join('\n');
  }
  return deck.join('\n');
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
): {
  scenes: Scene[];
  detectedLanguage: 'hi' | 'en';
  fallbackQueries: Record<string, string>;
  extraQueries: Record<string, string[]>;
  scriptSeed: number;
} {
  const detectedLanguage: 'hi' | 'en' =
    languageChoice === 'auto' ? detectLanguage(rawScript) : languageChoice;

  const scriptSeed = (hashString(rawScript.trim()) ^ Math.floor(Date.now() / 1000)) >>> 0;

  const rawSentences = splitIntoSentences(rawScript);
  if (rawSentences.length === 0) {
    return { scenes: [], detectedLanguage, fallbackQueries: {}, extraQueries: {}, scriptSeed };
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
  const extraQueries: Record<string, string[]> = {};
  const motions: Array<'zoom-in' | 'pan-right' | 'zoom-out' | 'pan-left'> = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
  const transitions: Array<'fade' | 'slideleft' | 'wipeleft'> = ['fade', 'slideleft', 'wipeleft'];

  const pickUnusedFallback = (seedOffset: number): string => {
    for (let step = 0; step < FALLBACK_QUERIES.length; step++) {
      const candidate = FALLBACK_QUERIES[(scriptSeed + seedOffset + step * 5) % FALLBACK_QUERIES.length];
      if (!usedQueries.has(candidate.toLowerCase())) return candidate;
    }
    return FALLBACK_QUERIES[(scriptSeed + seedOffset) % FALLBACK_QUERIES.length];
  };

  const scenes: Scene[] = finalChunks.map((chunk, idx) => {
    const { primary, fallback, keywords } = extractSearchQuery(chunk, (scriptSeed + idx) % FALLBACK_QUERIES.length);
    let query = primary;
    if (usedQueries.has(query.toLowerCase())) {
      if (!usedQueries.has(fallback.toLowerCase())) {
        query = fallback;
      } else if (keywords.length >= 2) {
        const alt = `${keywords[keywords.length - 1]} ${keywords[0]}`;
        query = usedQueries.has(alt.toLowerCase()) ? pickUnusedFallback(idx * 3 + 1) : alt;
      } else {
        query = pickUnusedFallback(idx * 3 + 1);
      }
    }
    usedQueries.add(query.toLowerCase());

    const id = uid('sc');
    const fb1 = fallback !== query ? fallback : pickUnusedFallback(idx * 3 + 2);
    const fb2 = keywords[0] && keywords[0] !== query ? keywords[0] : pickUnusedFallback(idx * 3 + 4);
    const fb3 = pickUnusedFallback(idx * 3 + 7);
    fallbackQueries[id] = fb1;
    extraQueries[id] = Array.from(new Set([fb1, fb2, fb3].filter((q) => q && q.toLowerCase() !== query.toLowerCase())));

    return {
      id,
      title: buildSceneTitle(chunk, idx, finalChunks.length, query),
      narration: chunk,
      subtitleText: chunk,
      visualDescription: buildVisualDescription(query, keywords, idx, finalChunks.length),
      searchQuery: query,
      duration: estimateDurationSeconds(chunk, detectedLanguage, settings.defaultVoiceRate),
      mediaType: 'none',
      motion: motions[(scriptSeed + idx) % motions.length],
      transition: idx === 0 ? 'none' : transitions[(scriptSeed + idx) % transitions.length],
      voiceName: voiceName ?? settings.defaultVoiceName ?? '',
      voiceRate: settings.defaultVoiceRate ?? 1.0,
      voicePitch: settings.defaultVoicePitch ?? 1.0,
    };
  });

  return { scenes, detectedLanguage, fallbackQueries, extraQueries, scriptSeed };
}
