import type { Scene, ScriptLanguage, StudioSettings } from '../types';
import { uid } from './format';

const EN_STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
  'has', 'his', 'how', 'new', 'now', 'old', 'see', 'two', 'three', 'four', 'five', 'way', 'who', 'did',
  'its', 'let', 'put', 'say', 'says', 'said', 'she', 'too', 'use', 'used', 'uses', 'using', 'that', 'with',
  'have', 'this', 'will', 'your', 'from', 'they', 'know', 'knows', 'known', 'want', 'wants', 'been', 'good',
  'much', 'some', 'very', 'when', 'come', 'comes', 'came', 'here', 'just', 'like', 'long', 'make', 'makes',
  'made', 'making', 'many', 'more', 'most', 'only', 'over', 'such', 'take', 'takes', 'took', 'than', 'them',
  'then', 'well', 'were', 'what', 'into', 'onto', 'about', 'after', 'also', 'back', 'because', 'could',
  'even', 'every', 'first', 'second', 'third', 'last', 'next', 'give', 'gives', 'gave', 'other', 'others',
  'right', 'left', 'should', 'since', 'still', 'their', 'there', 'these', 'think', 'thinks', 'thought',
  'those', 'through', 'today', 'tomorrow', 'yesterday', 'under', 'where', 'which', 'while', 'would',
  'always', 'never', 'really', 'single', 'being', 'across', 'around', 'before', 'between', 'during',
  'without', 'within', 'does', 'dont', 'didnt', 'cant', 'wont', 'isnt', 'arent', 'wasnt', 'werent',
  'thing', 'things', 'something', 'anything', 'everything', 'nothing', 'actually', 'basically', 'simply',
  'literally', 'maybe', 'probably', 'certainly', 'however', 'therefore', 'instead', 'already', 'become',
  'becomes', 'became', 'begin', 'begins', 'began', 'start', 'starts', 'started', 'keep', 'keeps', 'kept',
  'need', 'needs', 'needed', 'help', 'helps', 'helped', 'feel', 'feels', 'felt', 'find', 'finds', 'found',
  'tell', 'tells', 'told', 'show', 'shows', 'shown', 'look', 'looks', 'looked', 'turn', 'turns', 'turned',
  'bring', 'brings', 'brought', 'change', 'changes', 'changed', 'matter', 'matters', 'important',
  'different', 'possible', 'better', 'best', 'worst', 'great', 'amazing', 'wonderful', 'awesome', 'simple',
  'easy', 'hard', 'difficult', 'little', 'small', 'large', 'huge', 'tiny', 'real', 'true', 'false', 'right',
  'wrong', 'same', 'whole', 'full', 'part', 'parts', 'point', 'points', 'step', 'steps', 'reason', 'reasons',
  'fact', 'facts', 'easily', 'slowly', 'quickly', 'quietly', 'often', 'sometimes', 'usually', 'remember',
  'imagine', 'wonder', 'wondered', 'video', 'watch', 'share', 'follow', 'comment', 'subscribe', 'hello',
  'welcome', 'please', 'thank', 'thanks', 'going', 'getting', 'gets', 'goes', 'went', 'done', 'doing',
  'having', 'able', 'ever', 'each', 'both', 'either', 'neither', 'much', 'less', 'least', 'almost', 'enough',
  'quite', 'rather', 'towards', 'toward', 'against', 'above', 'below', 'near', 'far', 'away', 'down', 'upon',
  'once', 'twice', 'again', 'soon', 'later', 'early', 'late', 'ever', 'yet', 'still', 'just', 'very',
  'minute', 'minutes', 'hour', 'hours', 'day', 'days', 'week', 'weeks', 'month', 'months', 'year', 'years',
  'time', 'times', 'daily', 'everyday', 'anyone', 'everyone', 'someone', 'nobody', 'myself', 'yourself',
  'himself', 'herself', 'itself', 'ourselves', 'themselves', 'person', 'people', 'human', 'life', 'world',
  'mean', 'means', 'call', 'called', 'move', 'moves', 'live', 'lives', 'stay', 'stays', 'try', 'tries',
  'tried', 'trying', 'know', 'understand', 'learn', 'create', 'build', 'grow', 'grows', 'improve',
  'focus', 'power', 'powerful', 'secret', 'secrets', 'tips', 'tip', 'guide', 'lesson', 'story',
  'thats', 'whats', 'heres', 'theres', 'whos', 'hes', 'shes', 'theyre', 'youre', 'ive', 'ill',
  'youve', 'youll', 'youd', 'theyve', 'theyll', 'weve', 'couldnt', 'wouldnt', 'shouldnt', 'hasnt',
  'havent', 'hadnt', 'doesnt', 'lets', 'why', 'although', 'though', 'unless', 'until', 'whether',
  'whatever', 'whenever', 'wherever', 'whoever', 'everywhere', 'anywhere', 'somewhere', 'nowhere',
  'anyway', 'besides', 'moreover', 'furthermore', 'meanwhile', 'otherwise', 'indeed', 'finally',
  'suddenly', 'immediately', 'especially', 'mostly', 'nearly', 'completely', 'totally', 'exactly',
  'directly', 'clearly', 'truly', 'highly', 'deeply', 'strongly', 'greatly', 'hardly', 'barely',
  'merely', 'recently', 'lately', 'currently', 'eventually', 'gradually', 'constantly', 'frequently',
  'rarely', 'generally', 'normally', 'typically', 'mainly', 'largely', 'slightly', 'fairly',
  'extremely', 'incredibly', 'absolutely', 'entirely', 'fully', 'brave', 'strong', 'weak', 'proud',
  'respect', 'respected', 'respects', 'honest', 'kind', 'wise', 'clever', 'smart', 'brave', 'habit',
  'habits', 'roam', 'roaming', 'roams', 'drink', 'drinking', 'drinks', 'eat', 'eating', 'eats',
  'million', 'millions', 'billion', 'thousand', 'hundred', 'visit', 'visits', 'visited', 'visiting',
  'tourist', 'tourists', 'beautiful', 'famous', 'popular', 'common', 'special', 'unique', 'normal',
  'regular', 'natural', 'proper', 'correct', 'favorite', 'favourite', 'hot', 'cold', 'warm', 'cool',
  'big', 'fast', 'slow', 'high', 'low', 'deep', 'wide', 'fresh', 'clean', 'pure', 'nice', 'fine',
  'glad', 'rich', 'poor', 'tired', 'busy', 'free', 'ready', 'sure', 'clear', 'certain', 'like',
  'liked', 'loves', 'loved', 'love', 'enjoy', 'enjoys', 'enjoyed', 'want', 'wanted', 'need', 'needs',
]);

// Romanized Hindi (Hinglish) filler & grammar words — never send these to English stock search
const HINGLISH_STOP_WORDS = new Set([
  'mera', 'meri', 'mere', 'tera', 'teri', 'tere', 'tumhara', 'tumhari', 'tumhare', 'aapka', 'aapki', 'aapke',
  'hamara', 'hamari', 'hamare', 'humara', 'humari', 'humare', 'apna', 'apni', 'apne', 'uska', 'uski', 'uske',
  'iska', 'iski', 'iske', 'unka', 'unki', 'unke', 'inka', 'inki', 'inke', 'jiska', 'jiski', 'jiske', 'kiska',
  'main', 'mein', 'maine', 'tumne', 'aapne', 'humne', 'usne', 'isne', 'unhone', 'inhone', 'mujhe', 'tujhe',
  'tumhe', 'aapko', 'hume', 'humein', 'usko', 'isko', 'unko', 'inko', 'jisko', 'jisse', 'kisko', 'unhe',
  'hoon', 'hain', 'hai', 'tha', 'thi', 'the', 'hoga', 'hogi', 'honge', 'hota', 'hoti', 'hote', 'hone',
  'hua', 'hui', 'huye', 'raha', 'rahi', 'rahe', 'rahega', 'rahegi', 'rehta', 'rehti', 'rehte', 'rehna',
  'raho', 'rahe', 'karna', 'karne', 'karta', 'karti', 'karte', 'karo', 'kiya', 'kiye', 'karenge', 'karega',
  'karegi', 'karu', 'karke', 'jaata', 'jaati', 'jaate', 'jata', 'jati', 'jate', 'jaana', 'jana', 'jane',
  'jaao', 'jao', 'gaya', 'gayi', 'gaye', 'jayega', 'jayegi', 'aata', 'aati', 'aate', 'aana', 'ana', 'aane',
  'aao', 'aaya', 'aayi', 'aaye', 'ayega', 'deta', 'deti', 'dete', 'dena', 'dene', 'diya', 'diye', 'dega',
  'leta', 'leti', 'lete', 'lena', 'lene', 'liya', 'liye', 'lega', 'sakta', 'sakti', 'sakte', 'chahiye',
  'chuka', 'chuki', 'chuke', 'padta', 'padti', 'padte', 'padna', 'padega', 'chalta', 'chalti', 'chalte',
  'milta', 'milti', 'milte', 'milna', 'mila', 'mili', 'mile', 'milega', 'banta', 'banti', 'bante', 'banana',
  'banata', 'banati', 'banate', 'banega', 'banegi', 'bana', 'bani', 'bane', 'rakhna', 'rakho', 'rakhta',
  'rakhte', 'lagta', 'lagti', 'lagte', 'laga', 'lagi', 'lage', 'dikhta', 'dikhti', 'dikhte', 'dekha',
  'dekho', 'dekhna', 'suno', 'sunna', 'suna', 'bolo', 'bolna', 'bola', 'kaha', 'kaho', 'kehna', 'batao',
  'batana', 'batata', 'socha', 'socho', 'mana', 'maano', 'paata', 'paate', 'pata', 'chalo', 'chale',
  'nahi', 'nahin', 'na', 'mat', 'bahut', 'bahot', 'bohot', 'zyada', 'jyada', 'thoda', 'thodi', 'thode',
  'kuch', 'kuchh', 'sab', 'sabhi', 'saare', 'sare', 'dono', 'pura', 'puri', 'poora', 'poori', 'ekdum',
  'sirf', 'bas', 'bilkul', 'zaroor', 'jarur', 'zaroori', 'jaruri', 'hamesha', 'kabhi', 'abhi', 'tabhi',
  'yahan', 'wahan', 'jahan', 'kahan', 'idhar', 'udhar', 'kaise', 'kaisa', 'kaisi', 'kyun', 'kyu', 'kyon',
  'kyuki', 'kyunki', 'agar', 'magar', 'lekin', 'par', 'phir', 'fir', 'aur', 'ya', 'toh', 'bhi', 'hi',
  'jaise', 'jaisa', 'jaisi', 'waise', 'waisa', 'waisi', 'jabki', 'taaki', 'taki', 'isliye', 'isiliye',
  'isse', 'uske', 'baad', 'pehle', 'pahle', 'saath', 'sath', 'bina', 'liye', 'wala', 'wali', 'wale',
  'tarah', 'baar', 'baat', 'cheez', 'chij', 'cheezen', 'wajah', 'matlab', 'bare', 'baare', 'fayda', 'fayde',
  'nuksan', 'nuksaan', 'shuru', 'khatam', 'wapas', 'andar', 'bahar', 'upar', 'neeche', 'niche', 'paas',
  'door', 'saamne', 'peeche', 'piche', 'accha', 'achha', 'achhi', 'acchi', 'achhe', 'bura', 'buri', 'bure',
  'bada', 'badi', 'bade', 'chota', 'chhota', 'chhoti', 'chhote', 'naya', 'nayi', 'naye', 'purana', 'purani',
  'asli', 'nakli', 'sahi', 'galat', 'asaan', 'asan', 'mushkil', 'khas', 'khaas', 'kitna', 'kitni', 'kitne',
  'sabse', 'khud', 'har', 'ek', 'do', 'teen', 'char', 'paanch', 'kya', 'kaun', 'konsa', 'kahan', 'kab',
  'jab', 'tab', 'aaj', 'kal', 'roz', 'rozana', 'jaldi', 'deri', 'dheere', 'tezi', 'uthna', 'uthne', 'utha',
  'utho', 'jaagna', 'samajh', 'samjhe', 'samjho', 'seekhna', 'seekho', 'puchho', 'peene', 'peena', 'khaane',
  'khane', 'karne', 'badal', 'badalta', 'badalti', 'badalte', 'badalna', 'aap', 'tum', 'hum', 'woh', 'yeh',
  'ye', 'wo', 'koi', 'kisi', 'jise', 'jinhe', 'unse', 'inse', 'humse', 'aapse', 'mujhse', 'tujhse', 'dosto',
  'namaste', 'namaskar', 'swagat', 'dekhiye', 'suniye', 'kijiye', 'dijiye', 'lijiye', 'jaiye', 'aaiye',
  'uthkar', 'baithkar', 'padhkar', 'likhkar', 'dekhkar', 'sunkar', 'khakar', 'peekar', 'nikal',
  'nikalna', 'nikalta', 'nikalti', 'nikalte', 'pasand', 'napasand', 'aadat', 'adat', 'garam', 'thanda',
  'thandi', 'meetha', 'meethi', 'taaza', 'peeta', 'peeti', 'peete', 'khaata', 'khaati', 'sochta',
  'sochti', 'padhta', 'padhti', 'likhta', 'likhti', 'chalna', 'chalne', 'chalta', 'chalti', 'baithna',
  'rojana', 'dinbhar', 'subah', 'shaam', 'baje', 'waale', 'waali', 'waala', 'karunga', 'karungi',
]);

// Words that are valid in both English and Hinglish — do not count these alone as signals of Hinglish
const AMBIGUOUS_EN_WORDS = new Set([
  'the', 'main', 'par', 'do', 'hi', 'no', 'to', 'in', 'is', 'he', 'me', 'ya', 'na', 'mat', 'bas',
  'rat', 'fool', 'sham', 'dar', 'kam', 'fal', 'bar', 'man', 'sun', 'log', 'bad', 'sad', 'ram',
  'jungle', 'mahal', 'guru', 'yoga', 'chai', 'roti', 'dosa', 'samosa', 'biryani', 'curry', 'bazaar',
  'karma', 'mantra', 'cheetah', 'khaki', 'loot', 'pundit', 'avatar', 'subah', 'shaam',
]);

// Time-of-day words should modify concrete subjects (e.g. "morning tea"), not beat them ("morning sunrise")
const TIME_MODIFIER_WORDS = new Set([
  'morning', 'afternoon', 'evening', 'sunrise', 'sunset', 'sunlight', 'daylight',
]);

// High-value concrete visual nouns/subjects — boosted above abstract words & adjectives
const CONCRETE_NOUNS = new Set([
  // Animals
  'lion', 'lions', 'tiger', 'tigers', 'elephant', 'elephants', 'dog', 'dogs', 'puppy', 'cat', 'cats', 'kitten',
  'horse', 'horses', 'cow', 'cows', 'buffalo', 'goat', 'sheep', 'deer', 'bear', 'wolf', 'fox', 'monkey',
  'rabbit', 'peacock', 'eagle', 'owl', 'parrot', 'pigeon', 'crow', 'sparrow', 'duck', 'swan', 'bird', 'birds',
  'fish', 'shark', 'whale', 'dolphin', 'turtle', 'frog', 'snake', 'cobra', 'crocodile', 'butterfly', 'bee',
  'ant', 'spider', 'camel', 'giraffe', 'zebra', 'panda', 'penguin', 'leopard', 'cheetah', 'wildlife',
  // Nature & weather
  'mountain', 'mountains', 'himalaya', 'himalayas', 'hill', 'hills', 'valley', 'volcano', 'forest', 'jungle',
  'tree', 'trees', 'bamboo', 'palm', 'flower', 'flowers', 'rose', 'lotus', 'sunflower', 'garden', 'park',
  'grass', 'leaf', 'leaves', 'river', 'ganga', 'lake', 'pond', 'waterfall', 'ocean', 'sea', 'beach', 'island',
  'wave', 'waves', 'desert', 'sand', 'dune', 'snow', 'ice', 'glacier', 'rain', 'raindrop', 'raindrops',
  'rainbow', 'cloud', 'clouds', 'sky', 'sunrise', 'sunset', 'sunlight', 'moon', 'star', 'stars', 'night',
  'lightning', 'storm', 'fire', 'flame', 'campfire', 'cave', 'rock', 'stone', 'field', 'farm', 'meadow',
  // Food & drink
  'tea', 'chai', 'coffee', 'milk', 'water', 'juice', 'mango', 'apple', 'banana', 'orange', 'grapes', 'fruit',
  'fruits', 'vegetable', 'vegetables', 'salad', 'rice', 'biryani', 'bread', 'roti', 'chapati', 'pizza',
  'burger', 'pasta', 'noodles', 'samosa', 'dosa', 'curry', 'cake', 'chocolate', 'honey', 'egg', 'eggs',
  'sweet', 'sweets', 'dessert', 'icecream', 'spice', 'spices', 'kitchen', 'cooking', 'chef', 'restaurant',
  'cafe', 'bakery', 'market', 'breakfast', 'dinner', 'lunch', 'meal', 'food',
  // People & professions
  'mother', 'father', 'parents', 'family', 'baby', 'child', 'children', 'kid', 'kids', 'boy', 'girl',
  'woman', 'man', 'couple', 'friends', 'grandmother', 'grandfather', 'doctor', 'nurse', 'teacher', 'student',
  'students', 'farmer', 'soldier', 'army', 'police', 'pilot', 'astronaut', 'scientist', 'engineer',
  'programmer', 'artist', 'painter', 'singer', 'dancer', 'musician', 'athlete', 'runner', 'king', 'queen',
  'princess', 'bride', 'groom', 'wedding', 'monk', 'priest', 'worker', 'firefighter',
  // Places & architecture
  'india', 'delhi', 'mumbai', 'jaipur', 'varanasi', 'kerala', 'kashmir', 'goa', 'agra', 'taj', 'mahal',
  'temple', 'mosque', 'church', 'gurudwara', 'fort', 'palace', 'castle', 'monument', 'statue', 'bridge',
  'tower', 'city', 'skyline', 'street', 'road', 'highway', 'village', 'home', 'house', 'room', 'bedroom',
  'school', 'classroom', 'college', 'university', 'library', 'hospital', 'clinic', 'office', 'desk',
  'factory', 'shop', 'store', 'mall', 'bank', 'hotel', 'airport', 'station', 'stadium', 'museum', 'theater',
  // Transport
  'car', 'cars', 'bus', 'truck', 'train', 'railway', 'metro', 'bike', 'motorcycle', 'scooter', 'bicycle',
  'cycle', 'auto', 'rickshaw', 'airplane', 'plane', 'helicopter', 'rocket', 'ship', 'boat', 'yacht',
  'tractor', 'ambulance', 'traffic',
  // Tech & objects
  'computer', 'laptop', 'keyboard', 'smartphone', 'phone', 'mobile', 'tablet', 'camera', 'television',
  'headphones', 'microphone', 'robot', 'drone', 'satellite', 'microscope', 'telescope', 'clock', 'watch',
  'alarm', 'book', 'books', 'notebook', 'pen', 'pencil', 'newspaper', 'letter', 'globe', 'umbrella',
  'candle', 'lamp', 'lantern', 'diya', 'mirror', 'glasses', 'money', 'cash', 'coin', 'coins', 'gold',
  'rupee', 'dollar', 'wallet', 'key', 'lock', 'trophy', 'medal', 'crown', 'sword', 'flag', 'balloon',
  'gift', 'bed', 'pillow', 'chair', 'table', 'window', 'door', 'stairs', 'medicine', 'pill', 'syringe',
  'stethoscope', 'bicycle', 'helmet', 'backpack', 'suitcase', 'guitar', 'piano', 'violin', 'drum', 'flute',
  // Activities, sports, culture
  'cricket', 'football', 'soccer', 'basketball', 'tennis', 'badminton', 'hockey', 'chess', 'swimming',
  'cycling', 'running', 'jogging', 'walking', 'hiking', 'climbing', 'yoga', 'meditation', 'gym', 'workout',
  'exercise', 'boxing', 'dancing', 'singing', 'painting', 'drawing', 'reading', 'writing', 'studying',
  'coding', 'sleeping', 'smiling', 'laughing', 'crying', 'praying', 'celebration', 'festival', 'diwali',
  'holi', 'eid', 'christmas', 'fireworks', 'concert', 'graduation', 'birthday', 'party', 'camping', 'travel',
  'solar', 'wind', 'windmill', 'electricity', 'battery',
  // Space
  'galaxy', 'nebula', 'planet', 'mars', 'jupiter', 'saturn', 'cosmos', 'universe', 'eclipse', 'spaceship',
  'comet', 'asteroid', 'earth',
]);

// Comprehensive Hindi (Devanagari) & Hinglish dictionary → crisp English concrete visual nouns
const HI_TO_EN: Record<string, string> = {
  // Time & sky
  'सूरज': 'sunrise', 'सूर्य': 'sunlight', 'सुबह': 'morning sunrise', 'प्रातः': 'sunrise', 'भोर': 'sunrise',
  'दोपहर': 'afternoon sunlight', 'शाम': 'sunset', 'संध्या': 'sunset', 'रात': 'night sky', 'रात्रि': 'night sky',
  'चाँद': 'moon night', 'चांद': 'moon night', 'चंद्रमा': 'moon', 'तारे': 'stars night', 'तारा': 'star night',
  'आकाश': 'sky clouds', 'आसमान': 'sky clouds', 'बादल': 'clouds sky', 'इंद्रधनुष': 'rainbow',
  'बारिश': 'rain', 'वर्षा': 'rain', 'बरसात': 'rain umbrella', 'तूफान': 'storm clouds', 'बिजली': 'lightning',
  'हवा': 'wind trees', 'धूप': 'sunlight', 'कोहरा': 'fog forest', 'ठंड': 'winter snow', 'सर्दी': 'winter snow',
  'गर्मी': 'summer sunlight', 'बसंत': 'spring flowers', 'मौसम': 'sky clouds',
  // Nature
  'प्रकृति': 'nature landscape', 'पृथ्वी': 'earth globe', 'धरती': 'green landscape', 'पहाड़': 'mountain',
  'पहाड़ों': 'mountains', 'पर्वत': 'mountain peak', 'हिमालय': 'himalaya mountains', 'घाटी': 'valley mountains',
  'जंगल': 'forest jungle', 'वन': 'forest trees', 'पेड़': 'tree forest', 'पौधा': 'plant green',
  'पौधे': 'plants garden', 'फूल': 'flowers', 'गुलाब': 'rose flower', 'कमल': 'lotus flower', 'बगीचा': 'garden flowers',
  'पार्क': 'park trees', 'नदी': 'river', 'गंगा': 'ganga river varanasi', 'समुद्र': 'ocean waves',
  'सागर': 'ocean beach', 'किनारा': 'beach ocean', 'झील': 'lake water', 'तालाब': 'pond water',
  'झरना': 'waterfall', 'पानी': 'water', 'जल': 'water', 'आग': 'fire flame', 'अग्नि': 'fire',
  'बर्फ': 'snow winter', 'रेगिस्तान': 'desert sand', 'रेत': 'sand desert', 'मिट्टी': 'soil farm',
  'पत्थर': 'rocks nature', 'गुफा': 'cave', 'ज्वालामुखी': 'volcano', 'द्वीप': 'island beach',
  // Animals
  'शेर': 'lion', 'बाघ': 'tiger', 'चीता': 'cheetah', 'तेंदुआ': 'leopard', 'हाथी': 'elephant',
  'कुत्ता': 'dog', 'पिल्ला': 'puppy', 'बिल्ली': 'cat', 'गाय': 'cow', 'भैंस': 'buffalo', 'घोड़ा': 'horse',
  'बकरी': 'goat', 'भेड़': 'sheep', 'हिरण': 'deer', 'भालू': 'bear', 'भेड़िया': 'wolf', 'लोमड़ी': 'fox',
  'बंदर': 'monkey', 'खरगोश': 'rabbit', 'ऊंट': 'camel desert', 'मोर': 'peacock', 'बाज': 'eagle',
  'उल्लू': 'owl', 'तोता': 'parrot', 'कबूतर': 'pigeon', 'कौआ': 'crow', 'चिड़िया': 'bird', 'पक्षी': 'birds flying',
  'बत्तख': 'duck', 'हंस': 'swan', 'मछली': 'fish', 'कछुआ': 'turtle', 'मेंढक': 'frog', 'सांप': 'snake',
  'साँप': 'snake', 'मगरमच्छ': 'crocodile', 'तितली': 'butterfly', 'मधुमक्खी': 'bee flower', 'चींटी': 'ant',
  'जानवर': 'wildlife animal', 'पशु': 'animals',
  // Food & drink
  'चाय': 'tea cup', 'कॉफी': 'coffee cup', 'दूध': 'milk glass', 'जूस': 'fruit juice', 'फल': 'fresh fruits',
  'आम': 'mango fruit', 'सेब': 'apple fruit', 'केला': 'banana fruit', 'संतरा': 'orange fruit', 'अंगूर': 'grapes',
  'सब्जी': 'vegetables', 'सब्जियां': 'fresh vegetables', 'रोटी': 'indian bread roti', 'चावल': 'rice bowl',
  'बिरयानी': 'biryani indian food', 'दाल': 'indian curry', 'समोसा': 'samosa', 'मिठाई': 'indian sweets',
  'केक': 'birthday cake', 'चॉकलेट': 'chocolate', 'शहद': 'honey', 'अंडा': 'eggs', 'पिज्जा': 'pizza',
  'बर्गर': 'burger', 'भोजन': 'indian meal food', 'खाना': 'food meal', 'नाश्ता': 'breakfast', 'रसोई': 'kitchen cooking',
  'मसाले': 'indian spices',
  // People & family
  'माँ': 'mother child', 'माता': 'mother child', 'मम्मी': 'mother child', 'पिता': 'father child', 'पापा': 'father child',
  'परिवार': 'family', 'बच्चा': 'child', 'बच्चे': 'children playing', 'बचपन': 'children playing',
  'लड़का': 'boy', 'लड़की': 'girl', 'महिला': 'woman', 'औरत': 'woman', 'आदमी': 'man', 'पुरुष': 'man',
  'दादी': 'grandmother', 'दादा': 'grandfather', 'दोस्त': 'friends', 'मित्र': 'friends', 'दोस्ती': 'friends smiling',
  'प्रेम': 'couple sunset', 'प्यार': 'couple sunset', 'शादी': 'indian wedding', 'विवाह': 'indian wedding',
  'दुल्हन': 'bride wedding', 'राजा': 'king palace', 'रानी': 'queen palace', 'राजकुमारी': 'princess castle',
  // Professions
  'किसान': 'farmer field', 'खेती': 'farm agriculture', 'खेत': 'green farm field', 'फसल': 'crop harvest field',
  'डॉक्टर': 'doctor hospital', 'नर्स': 'nurse hospital', 'अस्पताल': 'hospital', 'दवा': 'medicine pills',
  'दवाई': 'medicine pills', 'इलाज': 'doctor hospital', 'बीमारी': 'hospital doctor',
  'शिक्षक': 'teacher classroom', 'टीचर': 'teacher classroom', 'गुरु': 'teacher', 'छात्र': 'student studying',
  'विद्यार्थी': 'student studying', 'सैनिक': 'soldier army', 'फौजी': 'soldier army', 'सेना': 'army soldiers',
  'पुलिस': 'police officer', 'पायलट': 'airplane pilot', 'वैज्ञानिक': 'scientist laboratory',
  'इंजीनियर': 'engineer', 'कलाकार': 'artist painting', 'गायक': 'singer microphone', 'खिलाड़ी': 'athlete sports',
  'मजदूर': 'construction worker', 'व्यापारी': 'business office',
  // Places & India
  'भारत': 'india monument', 'देश': 'india flag', 'तिरंगा': 'indian flag', 'दिल्ली': 'delhi india',
  'मुंबई': 'mumbai city', 'जयपुर': 'jaipur palace', 'काशी': 'varanasi ghat', 'बनारस': 'varanasi ghat',
  'ताजमहल': 'taj mahal', 'मंदिर': 'hindu temple', 'मस्जिद': 'mosque', 'चर्च': 'church', 'गुरुद्वारा': 'golden temple',
  'किला': 'indian fort', 'महल': 'palace architecture', 'गांव': 'indian village', 'गाँव': 'indian village',
  'शहर': 'city skyline', 'सड़क': 'road highway', 'बाजार': 'indian market street', 'दुकान': 'shop market',
  'घर': 'house home', 'मकान': 'house', 'कमरा': 'bedroom room', 'स्कूल': 'school classroom',
  'विद्यालय': 'school classroom', 'कॉलेज': 'university campus', 'पुस्तकालय': 'library books',
  'ऑफिस': 'office desk', 'दफ्तर': 'office laptop', 'कारखाना': 'factory', 'होटल': 'hotel',
  'हवाईअड्डा': 'airport airplane', 'स्टेशन': 'train station', 'पुल': 'bridge river', 'बैंक': 'bank building',
  // Transport
  'कार': 'car driving', 'गाड़ी': 'car road', 'बस': 'bus road', 'ट्रक': 'truck highway', 'ट्रेन': 'train railway',
  'रेल': 'train railway', 'मेट्रो': 'metro train', 'बाइक': 'motorcycle', 'साइकिल': 'bicycle',
  'जहाज': 'ship ocean', 'नाव': 'boat lake', 'हवाई': 'airplane flight', 'विमान': 'airplane sky',
  'हेलीकॉप्टर': 'helicopter', 'रॉकेट': 'rocket launch', 'ट्रैक्टर': 'tractor farm', 'ट्रैफिक': 'city traffic',
  // Education & work
  'किताब': 'book reading', 'किताबें': 'books library', 'पुस्तक': 'book', 'कॉपी': 'notebook pen',
  'कलम': 'pen writing', 'पढ़ाई': 'student studying', 'पढ़ना': 'reading book', 'परीक्षा': 'student exam writing',
  'शिक्षा': 'education classroom', 'ज्ञान': 'library books', 'लिखना': 'writing notebook', 'अखबार': 'newspaper',
  'नौकरी': 'office laptop', 'व्यापार': 'business meeting', 'बिजनेस': 'business office', 'काम': 'office desk laptop',
  'मेहनत': 'working desk laptop', 'सफलता': 'trophy celebration', 'लक्ष्य': 'mountain peak climber',
  'जीत': 'trophy celebration', 'हिम्मत': 'mountain climber', 'पैसा': 'money cash', 'पैसे': 'money coins',
  'रुपये': 'indian rupee money', 'धन': 'gold coins money', 'सोना': 'gold jewelry', 'बचत': 'piggy bank coins',
  // Health & lifestyle
  'योग': 'yoga meditation', 'योगा': 'yoga', 'ध्यान': 'meditation peaceful', 'व्यायाम': 'exercise workout',
  'कसरत': 'gym workout', 'जिम': 'gym fitness', 'दौड़': 'running athlete', 'दौड़ना': 'running park',
  'टहलना': 'walking park', 'सेहत': 'healthy fitness', 'स्वास्थ्य': 'fitness healthy', 'शरीर': 'fitness workout',
  'नींद': 'sleeping bed', 'सोने': 'sleeping bed', 'आराम': 'relaxing sofa', 'खुशी': 'happy smiling',
  'मुस्कान': 'smiling happy', 'हंसी': 'laughing happy', 'उदास': 'sad rain window', 'रो': 'sad person',
  'गुस्सा': 'angry storm', 'डर': 'dark forest night', 'शांति': 'peaceful lake sunrise', 'ऊर्जा': 'sunlight runner',
  'प्रार्थना': 'prayer temple candle', 'पूजा': 'temple diya prayer', 'दिल': 'heart light', 'दिमाग': 'chess thinking',
  // Tech
  'कंप्यूटर': 'computer desk', 'लैपटॉप': 'laptop workspace', 'मोबाइल': 'smartphone', 'फोन': 'smartphone',
  'इंटरनेट': 'laptop technology', 'तकनीक': 'technology circuit', 'रोबोट': 'robot technology',
  'कैमरा': 'camera photography', 'टीवी': 'television living room', 'घड़ी': 'clock watch', 'अलार्म': 'alarm clock morning',
  'विज्ञान': 'science laboratory', 'अंतरिक्ष': 'galaxy space', 'ब्रह्मांड': 'universe galaxy', 'ग्रह': 'planet space',
  // Culture, festivals & arts
  'त्योहार': 'indian festival lights', 'दीवाली': 'diwali diya lights', 'दिवाली': 'diwali lights',
  'दीया': 'diya oil lamp', 'होली': 'holi colors festival', 'ईद': 'eid mosque moon', 'क्रिसमस': 'christmas tree lights',
  'पटाखे': 'fireworks night', 'संगीत': 'music guitar', 'गाना': 'guitar music', 'गिटार': 'guitar',
  'पियानो': 'piano', 'बांसुरी': 'flute', 'तबला': 'tabla drums', 'नृत्य': 'indian classical dance',
  'नाच': 'dancing festival', 'कला': 'painting art', 'चित्र': 'painting brush art', 'रंग': 'colorful paint',
  'खेल': 'sports stadium', 'क्रिकेट': 'cricket stadium', 'फुटबॉल': 'football soccer', 'शतरंज': 'chess board',
  'तैराकी': 'swimming pool', 'कपड़े': 'colorful clothes', 'ताज': 'gold crown', 'तलवार': 'sword',
  'मोमबत्ती': 'candle flame', 'लालटेन': 'lantern night', 'छाता': 'umbrella rain', 'चश्मा': 'glasses',
  'रोशनी': 'glowing lights', 'प्रकाश': 'sunlight rays', 'अंधेरा': 'dark night', 'इतिहास': 'ancient monument',
  'सफर': 'train road travel', 'यात्रा': 'travel road', 'रास्ता': 'winding road', 'मंजिल': 'mountain peak',
  'समय': 'clock watch', 'जन्मदिन': 'birthday cake candles', 'उपहार': 'gift box', 'सपने': 'dreaming starry sky',
  'किताबों': 'books library', 'राम': 'ram temple ayodhya', 'कृष्ण': 'krishna temple flute', 'शिव': 'shiva statue temple',
  'हनुमान': 'temple india', 'गणेश': 'ganesh festival india', 'भूत': 'haunted dark house', 'डरावनी': 'dark foggy forest',
  // Hinglish equivalents
  'subah': 'morning sunrise', 'suraj': 'sunrise', 'surya': 'sunlight', 'shaam': 'sunset', 'sham': 'sunset',
  'raat': 'night sky', 'rat': 'night sky', 'chand': 'moon night', 'chaand': 'moon night', 'taare': 'stars night',
  'tare': 'stars night', 'aasman': 'sky clouds', 'asman': 'sky clouds', 'baadal': 'clouds sky', 'badal': 'clouds sky',
  'baarish': 'rain', 'barish': 'rain', 'barsat': 'rain umbrella', 'toofan': 'storm clouds', 'bijli': 'lightning',
  'hawa': 'wind trees', 'dhoop': 'sunlight', 'thand': 'winter snow', 'sardi': 'winter snow', 'garmi': 'summer sunlight',
  'barf': 'snow winter', 'pahad': 'mountain', 'pahaad': 'mountain', 'pahadon': 'mountains', 'jungle': 'forest jungle',
  'ped': 'tree forest', 'paudha': 'plant green', 'phool': 'flowers', 'fool': 'flowers', 'gulab': 'rose flower',
  'kamal': 'lotus flower', 'bagicha': 'garden flowers', 'nadi': 'river', 'samundar': 'ocean waves', 'samudra': 'ocean',
  'jheel': 'lake water', 'jharna': 'waterfall', 'paani': 'water', 'pani': 'water', 'aag': 'fire flame',
  'registan': 'desert sand', 'mitti': 'soil farm', 'dharti': 'green landscape', 'prithvi': 'earth globe',
  'duniya': 'earth globe', 'antariksh': 'galaxy space', 'brahmand': 'universe galaxy',
  'sher': 'lion', 'baagh': 'tiger', 'bagh': 'tiger', 'haathi': 'elephant', 'hathi': 'elephant', 'kutta': 'dog',
  'doggie': 'dog', 'billi': 'cat', 'gaay': 'cow', 'ghoda': 'horse', 'hiran': 'deer', 'bhalu': 'bear',
  'bandar': 'monkey', 'khargosh': 'rabbit', 'mor': 'peacock', 'tota': 'parrot', 'kabootar': 'pigeon',
  'chidiya': 'bird', 'pakshi': 'birds flying', 'machli': 'fish', 'saanp': 'snake', 'saamp': 'snake',
  'titli': 'butterfly', 'janwar': 'wildlife animal',
  'chai': 'tea cup', 'doodh': 'milk glass', 'dudh': 'milk glass', 'phal': 'fresh fruits', 'fal': 'fresh fruits',
  'aam': 'mango fruit', 'seb': 'apple fruit', 'kela': 'banana fruit', 'sabzi': 'vegetables', 'sabji': 'vegetables',
  'roti': 'indian bread roti', 'chawal': 'rice bowl', 'mithai': 'indian sweets', 'khana': 'food meal',
  'bhojan': 'indian meal', 'nashta': 'breakfast', 'rasoi': 'kitchen cooking',
  'maa': 'mother child', 'mummy': 'mother child', 'papa': 'father child', 'pita': 'father child',
  'parivar': 'family', 'bachcha': 'child', 'bacha': 'child', 'bacche': 'children playing', 'bachche': 'children playing',
  'bachpan': 'children playing', 'ladka': 'boy', 'ladki': 'girl', 'aurat': 'woman', 'aadmi': 'man',
  'dost': 'friends', 'dosti': 'friends smiling', 'pyaar': 'couple sunset', 'pyar': 'couple sunset',
  'mohabbat': 'couple sunset', 'ishq': 'couple sunset', 'shaadi': 'indian wedding', 'shadi': 'indian wedding',
  'dulhan': 'bride wedding', 'raja': 'king palace', 'rani': 'queen palace',
  'kisan': 'farmer field', 'kisaan': 'farmer field', 'kheti': 'farm agriculture', 'khet': 'green farm field',
  'aspatal': 'hospital', 'dawai': 'medicine pills', 'dawa': 'medicine pills', 'sainik': 'soldier army',
  'fauji': 'soldier army', 'fauj': 'army soldiers', 'sena': 'army soldiers',
  'bharat': 'india monument', 'desh': 'india flag', 'tiranga': 'indian flag', 'tajmahal': 'taj mahal',
  'mandir': 'hindu temple', 'masjid': 'mosque', 'qila': 'indian fort', 'kila': 'indian fort', 'mahal': 'palace',
  'gaon': 'indian village', 'gav': 'indian village', 'shehar': 'city skyline', 'shahar': 'city skyline',
  'sadak': 'road highway', 'bazaar': 'indian market street', 'bazar': 'indian market street', 'dukaan': 'shop market',
  'dukan': 'shop market', 'ghar': 'house home', 'kamra': 'bedroom room', 'pul': 'bridge river',
  'gaadi': 'car road', 'gadi': 'car road', 'naav': 'boat lake', 'jahaj': 'ship ocean',
  'kitab': 'book reading', 'kitabein': 'books library', 'padhai': 'student studying', 'padhna': 'reading book',
  'shiksha': 'education classroom', 'gyan': 'library books', 'kalam': 'pen writing', 'likhna': 'writing notebook',
  'naukri': 'office laptop', 'vyapar': 'business meeting', 'kaam': 'office desk laptop', 'kam': 'office desk',
  'mehnat': 'working desk laptop', 'safalta': 'trophy celebration', 'lakshya': 'mountain peak climber',
  'jeet': 'trophy celebration', 'himmat': 'mountain climber', 'paisa': 'money cash', 'paise': 'money coins',
  'rupaye': 'indian rupee money', 'dhan': 'gold coins money', 'bachat': 'piggy bank coins',
  'sehat': 'healthy fitness', 'sehatmand': 'healthy fitness', 'swasthya': 'fitness healthy', 'sharir': 'fitness workout',
  'kasrat': 'gym workout', 'daud': 'running athlete', 'daudna': 'running park', 'tehalna': 'walking park',
  'neend': 'sleeping bed', 'nind': 'sleeping bed', 'aaram': 'relaxing sofa', 'khushi': 'happy smiling',
  'muskaan': 'smiling happy', 'muskan': 'smiling happy', 'hansi': 'laughing happy', 'udaas': 'sad rain window',
  'udas': 'sad rain window', 'gussa': 'angry storm', 'darr': 'dark forest night', 'dar': 'dark forest night',
  'shanti': 'peaceful lake sunrise', 'pooja': 'temple diya prayer', 'puja': 'temple diya prayer', 'dil': 'heart light',
  'dimag': 'chess thinking', 'dimaag': 'chess thinking', 'ghadi': 'clock watch',
  'tyohar': 'indian festival lights', 'tyohaar': 'indian festival lights', 'patakhe': 'fireworks night',
  'sangeet': 'music guitar', 'gaana': 'guitar music', 'gana': 'guitar music', 'bansuri': 'flute',
  'naach': 'dancing festival', 'kala': 'painting art', 'rang': 'colorful paint', 'khel': 'sports stadium',
  'kapde': 'colorful clothes', 'mombatti': 'candle flame', 'chhata': 'umbrella rain', 'chashma': 'glasses',
  'roshni': 'glowing lights', 'andhera': 'dark night', 'itihas': 'ancient monument', 'safar': 'travel road',
  'yaatra': 'travel road', 'yatra': 'travel road', 'raasta': 'winding road', 'rasta': 'winding road',
  'manzil': 'mountain peak', 'samay': 'clock watch', 'waqt': 'clock watch', 'vakt': 'clock watch',
  'janamdin': 'birthday cake candles', 'sapna': 'dreaming starry sky', 'sapne': 'dreaming starry sky',
  'bhoot': 'haunted dark house', 'darawni': 'dark foggy forest', 'zindagi': 'walking sunrise road',
  'jeevan': 'walking sunrise road', 'aansoo': 'rain window sad', 'ansu': 'rain window sad',
};

// Only used if the ENTIRE script has zero recognizable visual words
export const FALLBACK_QUERIES = [
  'golden sunrise landscape',
  'peaceful nature landscape',
  'clouds blue sky',
  'soft city lights evening',
  'calm river nature',
  'sunlight forest trees',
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
  if (devanagariMatches && devanagariMatches.length >= 2) return 'hi';
  return 'en';
}

export function needsTranslation(text: string): boolean {
  if (/[\u0900-\u097F]/.test(text)) return true;
  const words = text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  let hits = 0;
  for (const w of words) {
    if (AMBIGUOUS_EN_WORDS.has(w)) continue;
    if (HINGLISH_STOP_WORDS.has(w) || (w.length >= 4 && HI_TO_EN[w])) {
      hits++;
      if (hits >= 2) return true;
    }
  }
  return false;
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
    const parts = block
      .split(/(?<=[.!?।])\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    sentences.push(...parts);
  }
  return sentences;
}

export type PacingMode = 'punchy' | 'balanced' | 'detailed';

export function splitScriptIntoChunks(rawScript: string, pacing: PacingMode = 'balanced'): string[] {
  const rawSentences = splitIntoSentences(rawScript);
  if (rawSentences.length === 0) return [];

  const maxWords = pacing === 'punchy' ? 14 : pacing === 'detailed' ? 28 : 20;
  const mergeMax = pacing === 'punchy' ? 9 : pacing === 'detailed' ? 22 : 12;
  const grouped: string[] = [];

  for (const sentence of rawSentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    if (words.length > maxWords * 1.35) {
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
      grouped[grouped.length - 1].split(/\s+/).length <= 4 &&
      grouped[grouped.length - 1].split(/\s+/).length + words.length <= mergeMax
    ) {
      grouped[grouped.length - 1] = `${grouped[grouped.length - 1]} ${sentence}`;
    } else {
      grouped.push(sentence);
    }
  }

  return grouped.slice(0, 20);
}

interface ExtractedVisuals {
  queries: string[]; // ordered best → broader, all derived directly from this sentence
  primary: string;
  nouns: string[]; // concrete nouns found
  hasMatch: boolean;
}

function singularize(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('es') && /(ches|shes|xes|zes|sses)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1);
  return word;
}

function extractVisualsFromText(original: string, translated?: string): ExtractedVisuals {
  const concrete: string[] = [];
  const timeMods: string[] = [];
  const properPhrases: string[] = [];
  const phrases: string[] = [];
  const secondary: string[] = [];

  const pushConcrete = (w: string) => {
    const clean = w.toLowerCase().trim();
    if (!clean || EN_STOP_WORDS.has(clean)) return;
    if (TIME_MODIFIER_WORDS.has(clean)) {
      if (!timeMods.includes(clean)) timeMods.push(clean);
      return;
    }
    if (!concrete.includes(clean)) concrete.push(clean);
  };
  const pushPhrase = (p: string) => {
    const clean = p.toLowerCase().trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (!phrases.includes(clean)) phrases.push(clean);
  };
  const pushProper = (p: string) => {
    const clean = p.toLowerCase().trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (!properPhrases.includes(clean)) properPhrases.push(clean);
  };

  const origIsIndicOrHinglish = needsTranslation(original);
  const hasRealTranslation = Boolean(
    translated &&
      translated.trim() &&
      translated.trim().toLowerCase() !== original.trim().toLowerCase()
  );

  // 1. Dictionary lookup on the original Hindi / Hinglish sentence.
  // For pure English sentences, only match Devanagari keys so English words like "rat", "fool", "mahal" never mis-map.
  const origTokens = original
    .replace(/[.,!?;:"'()[\]{}।\-—–/\\]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const tok of origTokens) {
    const isDevanagari = /[\u0900-\u097F]/.test(tok);
    const lower = tok.toLowerCase();
    const mapped = isDevanagari
      ? HI_TO_EN[tok]
      : origIsIndicOrHinglish && !AMBIGUOUS_EN_WORDS.has(lower)
        ? HI_TO_EN[lower]
        : lower === 'subah' || lower === 'shaam' || lower === 'chai'
          ? HI_TO_EN[lower]
          : undefined;
    if (mapped) {
      pushPhrase(mapped);
      for (const part of mapped.split(' ')) {
        pushConcrete(part);
      }
      continue;
    }
    // Safe Devanagari inflection stem match (only Devanagari words length >= 3)
    if (/^[\u0900-\u097F]{3,}$/.test(tok)) {
      let bestKey = '';
      for (const hiKey of Object.keys(HI_TO_EN)) {
        if (/^[\u0900-\u097F]{3,}$/.test(hiKey) && tok.startsWith(hiKey) && hiKey.length > bestKey.length) {
          bestKey = hiKey;
        }
      }
      if (bestKey) {
        const val = HI_TO_EN[bestKey];
        pushPhrase(val);
        for (const part of val.split(' ')) pushConcrete(part);
      }
    }
  }

  // 2. Scan translated English text (only if genuinely translated) AND original text for exact nouns
  const englishSources = hasRealTranslation ? [translated!, original] : [original];
  for (const src of englishSources) {
    const isGenuineEnglish = (hasRealTranslation && src === translated) || !origIsIndicOrHinglish;

    // Capture capitalized 2-word proper nouns (e.g. "Taj Mahal", "Virat Kohli", "Eiffel Tower", "New Delhi")
    if (isGenuineEnglish) {
      const properMatches = src.match(/\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/g) || [];
      for (const pm of properMatches) {
        const low = pm.toLowerCase();
        const parts = low.split(/\s+/);
        if (
          parts.length === 2 &&
          !EN_STOP_WORDS.has(parts[0]) &&
          !EN_STOP_WORDS.has(parts[1]) &&
          !TIME_MODIFIER_WORDS.has(parts[0])
        ) {
          pushProper(low);
        }
      }
    }

    const words = src
      .replace(/[^a-zA-Z\s']/g, ' ')
      .split(/\s+/)
      .map((w) =>
        w
          .toLowerCase()
          .replace(/^'+|'+$/g, '')
          .replace(/'(s|t|re|ve|ll|d|m)$/g, '')
          .replace(/'/g, '')
      )
      .filter((w) => w.length >= 3);

    for (const w of words) {
      if (EN_STOP_WORDS.has(w)) continue;
      if (!isGenuineEnglish && HINGLISH_STOP_WORDS.has(w)) continue;
      // Skip unmapped Hinglish words from the original sentence if already handled via HI_TO_EN
      if (src === original && origIsIndicOrHinglish && HI_TO_EN[w]) continue;

      // Normalize common compound nouns like riverbank -> river, walk -> walking
      const normalized = w === 'riverbank' ? 'river' : w === 'walk' ? 'walking' : w;
      const base = singularize(normalized);
      if (CONCRETE_NOUNS.has(normalized) || CONCRETE_NOUNS.has(base)) {
        pushConcrete(CONCRETE_NOUNS.has(base) ? base : normalized);
      } else if (TIME_MODIFIER_WORDS.has(normalized)) {
        pushConcrete(normalized);
      } else if (
        isGenuineEnglish &&
        normalized.length >= 4 &&
        !HINGLISH_STOP_WORDS.has(normalized) &&
        !/(ness|ment|tion|sion|able|ible|ally|ful|less|ous|ive)$/.test(normalized)
      ) {
        if (!secondary.includes(normalized)) secondary.push(normalized);
      }
    }
  }

  // Filter out phrases that only contain time modifiers if we already have real concrete subjects
  const subjectPhrases = phrases.filter((ph) => {
    const parts = ph.split(' ');
    return concrete.length === 0 || parts.some((p) => !TIME_MODIFIER_WORDS.has(p));
  });

  // 3. Build clean, specific → broad search queries strictly from THIS sentence
  const queries: string[] = [];
  const addQ = (q: string) => {
    const clean = q.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!clean) return;
    if (!queries.includes(clean)) queries.push(clean);
  };

  // Highest priority: exact 2-word proper noun (e.g. "taj mahal", "eiffel tower", "new delhi")
  for (const pp of properPhrases) {
    addQ(pp);
  }
  // Multi-word concrete subject pair from this sentence (e.g. "lion forest", "dog garden", "park walking")
  if (concrete.length >= 2) {
    addQ(`${concrete[0]} ${concrete[1]}`);
  }
  // Concrete dictionary phrase (e.g. "tea cup", "indian wedding", "cricket stadium")
  for (const ph of subjectPhrases) {
    if (ph.includes(' ')) addQ(ph);
  }
  // Single concrete subject + time modifier (e.g. "tea morning", "park sunset", "river sunrise")
  if (concrete.length >= 1 && timeMods.length >= 1) {
    addQ(`${concrete[0]} ${timeMods[0]}`);
  }
  // 3rd concrete noun combo if present
  if (concrete.length >= 3) {
    addQ(`${concrete[0]} ${concrete[2]}`);
  }
  // Concrete + strong secondary modifier (e.g. "coffee cafe", "car racing")
  if (concrete.length === 1 && secondary.length >= 1) {
    addQ(`${concrete[0]} ${secondary[0]}`);
  }
  // Single primary concrete noun (super reliable fallback when 2-word combo is too narrow!)
  if (concrete.length >= 1) {
    addQ(concrete[0]);
  }
  if (concrete.length >= 2) {
    addQ(concrete[1]);
  }
  // If no concrete noun matched, use top 2 meaningful secondary English words
  if (concrete.length === 0) {
    if (secondary.length >= 2) addQ(`${secondary[0]} ${secondary[1]}`);
    if (secondary.length >= 1) addQ(secondary[0]);
    if (secondary.length >= 2) addQ(secondary[1]);
  }
  // Only fall back to pure time-of-day phrases when no concrete subject or secondary noun exists
  if (concrete.length === 0 && secondary.length === 0 && timeMods.length > 0) {
    for (const ph of phrases) {
      if (ph.includes(' ')) addQ(ph);
    }
    addQ(`${timeMods[0]} sky`);
  }

  return {
    queries: queries.slice(0, 5),
    primary: queries[0] || '',
    nouns:
      concrete.length > 0
        ? concrete
        : properPhrases.length > 0
          ? properPhrases
          : secondary.length > 0
            ? secondary.slice(0, 3)
            : timeMods.slice(0, 1),
    hasMatch: queries.length > 0,
  };
}

export function estimateDurationSeconds(text: string, lang: 'hi' | 'en', rate = 1): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wps = (lang === 'hi' ? 2.2 : 2.5) * Math.max(0.6, Math.min(1.6, rate));
  const raw = words / wps + 0.8;
  return Math.max(3, Math.min(16, Math.round(raw * 2) / 2));
}

export function generateScenesFromScript(
  rawScript: string,
  languageChoice: ScriptLanguage,
  pacing: PacingMode,
  settings: StudioSettings,
  voiceName?: string,
  translatedChunks?: string[]
): {
  scenes: Scene[];
  detectedLanguage: 'hi' | 'en';
  fallbackQueries: Record<string, string>;
  extraQueries: Record<string, string[]>;
  scriptTopics: string[];
  scriptSeed: number;
} {
  const detectedLanguage: 'hi' | 'en' =
    languageChoice === 'auto' ? detectLanguage(rawScript) : languageChoice;

  const scriptSeed = (hashString(rawScript.trim()) ^ Math.floor(Date.now() / 1000)) >>> 0;
  const finalChunks = splitScriptIntoChunks(rawScript, pacing);

  if (finalChunks.length === 0) {
    return { scenes: [], detectedLanguage, fallbackQueries: {}, extraQueries: {}, scriptTopics: [], scriptSeed };
  }

  // Extract visual keywords for every scene first
  const extractedList = finalChunks.map((chunk, idx) =>
    extractVisualsFromText(chunk, translatedChunks?.[idx])
  );

  // Compute the dominant visual topics across the ENTIRE script (so connective lines stay on-topic!)
  const nounFreq = new Map<string, number>();
  for (const ex of extractedList) {
    const uniqueNouns = new Set(ex.nouns);
    for (const n of uniqueNouns) {
      const weight = TIME_MODIFIER_WORDS.has(n) ? 1 : CONCRETE_NOUNS.has(n) ? 4 : 2;
      nounFreq.set(n, (nounFreq.get(n) || 0) + weight);
    }
  }
  const rankedNouns = Array.from(nounFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([n]) => n);

  const scriptTopics: string[] = [];
  const firstPrimary = extractedList.find((e) => e.hasMatch && e.primary.includes(' '))?.primary;
  if (firstPrimary) scriptTopics.push(firstPrimary);
  for (const n of rankedNouns.slice(0, 4)) {
    if (!scriptTopics.includes(n)) scriptTopics.push(n);
  }
  if (rankedNouns.length >= 2) {
    const pair = `${rankedNouns[0]} ${rankedNouns[1]}`;
    if (!scriptTopics.includes(pair)) scriptTopics.push(pair);
  }
  if (scriptTopics.length === 0) {
    const firstMatched = extractedList.find((e) => e.hasMatch);
    if (firstMatched) scriptTopics.push(firstMatched.primary);
  }

  const fallbackQueries: Record<string, string> = {};
  const extraQueries: Record<string, string[]> = {};
  const motions: Array<'zoom-in' | 'pan-right' | 'zoom-out' | 'pan-left'> = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
  const transitions: Array<'fade' | 'slideleft' | 'wipeleft'> = ['fade', 'slideleft', 'wipeleft'];

  let lastGoodTopic = scriptTopics[0] || '';

  const scenes: Scene[] = finalChunks.map((chunk, idx) => {
    const ex = extractedList[idx];

    // If this sentence is connective/abstract with no visual words, inherit from previous scene or script topic!
    let primary = ex.primary;
    const extras: string[] = [...ex.queries.slice(1)];

    if (!primary) {
      const nextGood = extractedList.slice(idx + 1).find((e) => e.hasMatch)?.primary || '';
      primary =
        scriptTopics[idx % Math.max(1, scriptTopics.length)] ||
        lastGoodTopic ||
        nextGood ||
        FALLBACK_QUERIES[idx % FALLBACK_QUERIES.length];
    } else {
      lastGoodTopic = ex.nouns[0] || primary;
    }

    // Add script-level topics as on-topic backup queries (never random unrelated topics!)
    for (const t of scriptTopics) {
      if (t && t.toLowerCase() !== primary.toLowerCase() && !extras.includes(t)) {
        extras.push(t);
      }
    }

    // Only if we still have zero backup queries at all, append one neutral atmospheric scene
    if (extras.length === 0) {
      extras.push(FALLBACK_QUERIES[idx % FALLBACK_QUERIES.length]);
    }

    const id = uid('sc');
    const cleanExtras = Array.from(new Set(extras.filter((q) => q && q.toLowerCase() !== primary.toLowerCase()))).slice(0, 5);
    fallbackQueries[id] = cleanExtras[0] || primary;
    extraQueries[id] = cleanExtras;

    return {
      id,
      title: `Scene ${idx + 1}`,
      narration: chunk,
      subtitleText: chunk,
      visualDescription: primary,
      searchQuery: primary,
      duration: estimateDurationSeconds(chunk, detectedLanguage, settings.defaultVoiceRate),
      mediaType: 'none',
      motion: motions[(scriptSeed + idx) % motions.length],
      transition: idx === 0 ? 'none' : transitions[(scriptSeed + idx) % transitions.length],
      voiceName: voiceName ?? settings.defaultVoiceName ?? '',
      voiceRate: settings.defaultVoiceRate ?? 1.0,
      voicePitch: settings.defaultVoicePitch ?? 1.0,
    };
  });

  return { scenes, detectedLanguage, fallbackQueries, extraQueries, scriptTopics, scriptSeed };
}
