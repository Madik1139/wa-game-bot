import { BOT_JID_PREFIX } from '../../core/botIdentity.js';
import { normalizeComparableText, shuffleArray } from '../../core/utils.js';
import type {
  AbcCategory,
  AbcEvaluatedAnswer,
  AbcLetterMode,
  AbcPlayer,
  AbcRoundSubmission,
  AbcRules,
  AbcScoringMode,
  AbcSession,
} from './types.js';

export const ABC_MIN_PLAYERS = 2;
export const ABC_MAX_PLAYERS = 10;
export const ABC_MIN_FINGERS = 1;
export const ABC_MAX_FINGERS = 10;
export const ABC_UNIQUE_POINTS = 100;
export const ABC_DUPLICATE_POINTS = 50;
export const ABC_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const DEFAULT_ABC_RULES: Readonly<AbcRules> = {
  letterMode: 'jari',
  rounds: 5,
  fingerTimeoutSec: 20,
  answerTimeoutSec: 30,
  scoringMode: 'unik',
};

export function getEffectiveAbcRules(
  source?: Partial<AbcRules> | Pick<AbcSession, 'rules'> | null,
): AbcRules {
  const partial: Partial<AbcRules> =
    source && 'rules' in source
      ? (source.rules ?? {})
      : ((source as Partial<AbcRules> | null) ?? {});
  const letterMode: AbcLetterMode =
    partial.letterMode === 'acak' ? 'acak' : 'jari';
  const rounds =
    typeof partial.rounds === 'number' &&
    Number.isInteger(partial.rounds) &&
    partial.rounds >= 3 &&
    partial.rounds <= 10
      ? partial.rounds
      : DEFAULT_ABC_RULES.rounds;
  const fingerTimeoutSec =
    typeof partial.fingerTimeoutSec === 'number' &&
    Number.isInteger(partial.fingerTimeoutSec) &&
    partial.fingerTimeoutSec >= 10 &&
    partial.fingerTimeoutSec <= 45
      ? partial.fingerTimeoutSec
      : DEFAULT_ABC_RULES.fingerTimeoutSec;
  const answerTimeoutSec =
    typeof partial.answerTimeoutSec === 'number' &&
    Number.isInteger(partial.answerTimeoutSec) &&
    partial.answerTimeoutSec >= 15 &&
    partial.answerTimeoutSec <= 60
      ? partial.answerTimeoutSec
      : DEFAULT_ABC_RULES.answerTimeoutSec;
  const scoringMode: AbcScoringMode =
    partial.scoringMode === 'rebutan' ? 'rebutan' : 'unik';

  return {
    letterMode,
    rounds,
    fingerTimeoutSec,
    answerTimeoutSec,
    scoringMode,
  };
}

export function updateAbcRules(
  current: AbcRules,
  patch: Partial<AbcRules>,
): AbcRules {
  return getEffectiveAbcRules({ ...current, ...patch });
}

export type AbcErrorCode =
  | 'INVALID_PHASE'
  | 'ALREADY_JOINED'
  | 'ROOM_FULL'
  | 'NOT_ENOUGH_PLAYERS'
  | 'PLAYER_NOT_FOUND'
  | 'INVALID_FINGER_COUNT'
  | 'ALREADY_SUBMITTED_FINGER'
  | 'ALREADY_ANSWERED'
  | 'INVALID_ANSWER_FORMAT'
  | 'WRONG_INITIAL_LETTER';

export class AbcEngineError extends Error {
  readonly code: AbcErrorCode;

  constructor(code: AbcErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'AbcEngineError';
    this.code = code;
  }
}

const BOT_NAMES = ['Bot Jari', 'Bot Abjad', 'Bot Lima', 'Bot Cepat'] as const;

export const ABC_CATEGORIES: readonly AbcCategory[] = [
  { id: 'buah', label: 'Buah-buahan', emoji: '🍎' },
  { id: 'hewan', label: 'Hewan', emoji: '🐾' },
  { id: 'negara', label: 'Negara', emoji: '🌍' },
  { id: 'kota', label: 'Kota / Daerah', emoji: '🏙️' },
  { id: 'makanan', label: 'Makanan & Minuman', emoji: '🍜' },
  { id: 'benda', label: 'Benda', emoji: '📦' },
  { id: 'profesi', label: 'Profesi / Pekerjaan', emoji: '👩‍⚕️' },
  { id: 'tanaman', label: 'Sayuran & Tanaman', emoji: '🌿' },
  { id: 'transportasi', label: 'Transportasi', emoji: '🚗' },
  { id: 'olahraga', label: 'Olahraga', emoji: '⚽' },
];

/**
 * Curated offline category bank used for instant zero-AI validation
 * and Bot AI answer selection across A–Z.
 */
export const ABC_LOCAL_CATEGORY_BANK: Readonly<Record<string, readonly string[]>> = {
  buah: [
    'apel', 'anggur', 'alpukat', 'aprikot', 'asam',
    'belimbing', 'bengkuang', 'beri', 'blewah', 'blueberry',
    'ceri', 'cempedak', 'cihuy', 'cihl', 'cranberry',
    'durian', 'duku', 'delima', 'dondong',
    'enau', 'erbis',
    'frambos', 'feijoa',
    'gandaria', 'gowok', 'grapefruit',
    'huckleberry', 'hawthorn',
    'inti', 'ilama',
    'jeruk', 'jambu', 'jambu air', 'jambu biji', 'jambu mete', 'juwet',
    'kelapa', 'kiwi', 'kurma', 'kedondong', 'kesemek', 'kelengkeng', 'kawista', 'kismis', 'kranberi',
    'leci', 'lemon', 'lengkeng', 'limau', 'lontar', 'lobak',
    'mangga', 'manggis', 'melon', 'markisa', 'matoa', 'mengkudu', 'murbei',
    'nanas', 'nangka', 'naga', 'buah naga', 'nektarin',
    'oranye', 'olive',
    'pisang', 'pepaya', 'pir', 'persik', 'plum', 'pomelo',
    'quince',
    'rambutan', 'rasberi', 'rambai',
    'semangka', 'salak', 'sawo', 'sirsak', 'stroberi', 'srikaya', 'sukun', 'sunkist',
    'tomat', 'timun suri', 'terong belanda', 'tin', 'tamarillo',
    'ubi', 'ugli',
    'vanili',
    'waluh', 'wuni',
    'xigua',
    'yuzu',
    'zaitun',
  ],
  hewan: [
    'ayam', 'anjing', 'angsa', 'anoa', 'armadillo', 'albatros',
    'bebek', 'buaya', 'beruang', 'badak', 'banteng', 'babi', 'burung', 'belalang', 'bunglon', 'biawak', 'bintang laut',
    'cicak', 'cacing', 'capung', 'cendrawasih', 'cheetah', 'cumi', 'camar',
    'domba', 'dugong', 'dinosaurus',
    'elang', 'entok', 'emu',
    'flamingo', 'falkon',
    'gajah', 'gurita', 'gorila', 'gagak', 'gelatik',
    'harimau', 'hiu', 'hyena', 'hamster', 'hewan',
    'ikan', 'iguana', 'itik', 'impala',
    'jerapah', 'jangkrik', 'jalak', 'jaguar',
    'kucing', 'kuda', 'kambing', 'kelinci', 'kerbau', 'komodo', 'kupu kupu', 'kura kura', 'kodok', 'katak', 'kanguru', 'kancil', 'kepiting', 'kelelawar', 'kadal', 'kakatua', 'kecoa', 'kijang', 'koala', 'kumbang',
    'lumba lumba', 'landak', 'lalat', 'laba laba', 'lele', 'lebah', 'lintah', 'lutung', 'lipan',
    'monyet', 'macan', 'merpati', 'merak', 'musang', 'marmut', 'mencit',
    'nyamuk', 'nuri', 'naga',
    'orangutan', 'onta',
    'paus', 'panda', 'penguin', 'penyu', 'pelikan', 'pari', 'pipit', 'puyuh', 'piton',
    'quokka', 'quail',
    'rusa', 'rubah', 'rajawali', 'rakun', 'rayap',
    'sapi', 'singa', 'serigala', 'semut', 'siput', 'siamang', 'sotong', 'serangga',
    'tikus', 'tupai', 'tokek', 'tapir', 'tawon', 'trenggiling', 'tarantula', 'tenggiri', 'tiram',
    'ular', 'udang', 'ulat', 'unta', 'ubur ubur',
    'viper', 'vampir',
    'walet', 'wombat', 'walrus',
    'xerus',
    'yak', 'yuyu',
    'zebra',
  ],
  negara: [
    'amerika', 'amerika serikat', 'australia', 'argentina', 'arab saudi', 'afrika selatan', 'aljazair', 'austria', 'afganistan', 'albania', 'andorra', 'angola', 'armenia', 'azerbaijan',
    'belanda', 'belgia', 'brasil', 'brazil', 'brunei', 'bulgaria', 'bangladesh', 'bahrain', 'bolivia', 'bosnia', 'bhutan', 'belarus',
    'chili', 'cile', 'china', 'cina', 'ceko',
    'denmark', 'dominika',
    'ekuador', 'estonia', 'etiopia', 'el salvador',
    'filipina', 'finlandia', 'fiji',
    'ghana', 'georgia', 'guatemala', 'guinea', 'guyana', 'gabon', 'gambia',
    'hongaria', 'hungaria', 'honduras', 'haiti',
    'indonesia', 'india', 'inggris', 'italia', 'irak', 'iran', 'irlandia', 'islandia', 'israel',
    'jepang', 'jerman', 'jamaika', 'yordania',
    'kanada', 'korea selatan', 'korea utara', 'kamboja', 'kolombia', 'kroasia', 'kuba', 'kuwait', 'kenya', 'kazakhstan', 'kosta rika',
    'laos', 'lebanon', 'libya', 'luksemburg', 'latvia', 'lituania', 'liberia',
    'malaysia', 'mesir', 'meksiko', 'maroko', 'myanmar', 'mongolia', 'maladewa', 'malta', 'monako', 'madagaskar', 'mali',
    'norwegia', 'nepal', 'nigeria', 'nikaragua', 'namibia', 'niger',
    'oman',
    'prancis', 'perancis', 'portugal', 'polandia', 'pakistan', 'peru', 'panama', 'paraguay', 'palestina', 'papua nugini',
    'qatar',
    'rusia', 'rumania', 'rwanda',
    'singapura', 'spanyol', 'swedia', 'swiss', 'selandia baru', 'suriah', 'sudan', 'senegal', 'serbia', 'slowakia', 'slovenia', 'sri lanka', 'somalia',
    'thailand', 'turki', 'tiongkok', 'taiwan', 'timor leste', 'tunisia', 'tanzania', 'togo', 'tonga',
    'ukraina', 'uruguay', 'uzbekistan', 'uganda', 'uni emirat arab',
    'vietnam', 'venezuela', 'vatikan', 'vanuatu',
    'wales',
    'yaman', 'yunani', 'yordania',
    'zimbabwe', 'zambia',
  ],
  kota: [
    'ambon', 'aceh', 'athena', 'amsterdam', 'ankara', 'auckland',
    'bandung', 'bogor', 'bekasi', 'bali', 'balikpapan', 'banjarmasin', 'batam', 'bengkulu', 'blitar', 'bontang', 'bangkok', 'beijing', 'berlin', 'boston', 'brussels',
    'cirebon', 'cilacap', 'cimahi', 'cilegon', 'cianjur', 'chicago', 'cairo',
    'depok', 'denpasar', 'dumai', 'delhi', 'dubai', 'dublin', 'dili',
    'ende', 'edinburgh',
    'flores', 'frankfurt', 'florence',
    'garut', 'gorontalo', 'gresik', 'gowa', 'geneva',
    'hanoi', 'hiroshima', 'helsinki', 'hongkong', 'houston',
    'indramayu', 'istanbul',
    'jakarta', 'jambi', 'jayapura', 'jember', 'jepara', 'jombang', 'jogja',
    'kediri', 'kendari', 'kupang', 'karawang', 'klaten', 'kudus', 'kuala lumpur', 'kyoto', 'kairo',
    'lampung', 'lombok', 'lumajang', 'lhokseumawe', 'lubuklinggau', 'london', 'lisbon', 'los angeles', 'lima',
    'medan', 'makassar', 'malang', 'manado', 'mataram', 'madiun', 'magelang', 'mojokerto', 'madrid', 'manila', 'mekkah', 'melbourne', 'milan', 'moskow', 'mumbai',
    'nganjuk', 'ngawi', 'nagasaki', 'nairobi', 'new york',
    'osaka', 'oslo', 'ottawa', 'oxford',
    'palembang', 'padang', 'pekanbaru', 'pontianak', 'palu', 'palangkaraya', 'pasuruan', 'pekalongan', 'probolinggo', 'purwokerto', 'paris', 'perth', 'praha', 'phnom penh',
    'quebec', 'quito',
    'rembang', 'riau', 'roma', 'riyadh', 'rotterdam', 'rio de janeiro',
    'surabaya', 'semarang', 'solo', 'surakarta', 'samarinda', 'serang', 'sukabumi', 'sidoarjo', 'salatiga', 'singkawang', 'sorong', 'seoul', 'shanghai', 'sydney', 'singapura', 'stockholm',
    'tangerang', 'tasikmalaya', 'tegal', 'ternate', 'tarakan', 'tuban', 'tulungagung', 'tokyo', 'toronto', 'taipei', 'teheran',
    'ubud', 'ujung pandang', 'utrecht',
    'venice', 'vienna', 'vancouver', 'vientiane',
    'wonogiri', 'wonosobo', 'wina', 'warsawa', 'washington', 'wellington',
    'xian',
    'yogyakarta', 'yogya', 'yokohama', 'yangon',
    'zurich', 'zagreb',
  ],
  makanan: [
    'ayam goreng', 'ayam bakar', 'ayam geprek', 'arem arem', 'air putih', 'asinan', 'apem',
    'bakso', 'bubur', 'bubur ayam', 'bakmi', 'burger', 'brownies', 'bika ambon', 'batagor', 'biskuit', 'bolu', 'bandrek', 'bajigur', 'boba',
    'cendol', 'coto', 'capcay', 'cilok', 'cireng', 'cimol', 'combro', 'cokelat', 'cappuccino', 'cincau', 'cumi goreng',
    'donat', 'dodol', 'dawet', 'dendeng', 'dimsum', 'dadar gulung',
    'es teh', 'es jeruk', 'es campur', 'es teler', 'es krim', 'empek empek', 'empal', 'emping',
    'fuyunghai', 'fanta',
    'gado gado', 'gudeg', 'gulai', 'gorengan', 'getuk', 'gulali', 'garang asem',
    'hotdog', 'hamburger',
    'ikan bakar', 'ikan goreng', 'indomie', 'infused water',
    'jus', 'jus alpukat', 'jus mangga', 'jamu', 'jenang', 'jajan', 'jajanan',
    'kopi', 'ketoprak', 'ketupat', 'kerak telor', 'kerupuk', 'keripik', 'kue', 'klepon', 'kolak', 'kebab', 'karedok', 'kwetiau', 'kroket', 'kue cubit', 'kue lapis',
    'lontong', 'lumpia', 'lemper', 'laksa', 'lalapan', 'lodeh', 'lasagna', 'latte', 'lemon tea',
    'mie ayam', 'mie goreng', 'martabak', 'mendoan', 'mi instan', 'milkshake', 'matcha', 'mochi', 'misoa', 'mangut',
    'nasi goreng', 'nasi uduk', 'nasi padang', 'nasi kuning', 'nasi pecel', 'nasi liwet', 'nugget', 'nastar',
    'opor', 'opor ayam', 'onde onde', 'otak otak', 'oncom', 'omelet', 'orak arik',
    'pempek', 'pecel', 'pecel lele', 'pizza', 'puding', 'perkedel', 'papeda', 'pastel', 'pepes', 'pisang goreng', 'pukis', 'pasta', 'pancake', 'popcorn',
    'quiche',
    'rendang', 'rawon', 'rujak', 'roti', 'roti bakar', 'risoles', 'ramen', 'rica rica', 'rempeyek', 'rengginang',
    'sate', 'soto', 'soto ayam', 'seblak', 'siomay', 'semur', 'sup', 'sop buntut', 'susu', 'sirup', 'serabi', 'sushi', 'steak', 'spageti', 'salad', 'sandwich', 'sosis', 'sayur asem',
    'teh', 'tempe', 'tahu', 'tahu gejrot', 'tahu bulat', 'tongseng', 'tumpeng', 'tape', 'telur dadar', 'telur balado', 'timlo', 'tiwul', 'takoyaki', 'taro',
    'urap', 'udon', 'ubi goreng',
    'vla',
    'wajik', 'wedang', 'wedang jahe', 'wedang ronde', 'waffle',
    'xigua',
    'yogurt', 'yakult', 'yakiniku',
    'zuppa soup',
  ],
  benda: [
    'amplop', 'anting', 'antena', 'asbak', 'akuarium', 'album',
    'buku', 'bantal', 'botol', 'baju', 'bola', 'baskom', 'bedak', 'benang', 'bingkai', 'bolpoin', 'baterai', 'bel',
    'cermin', 'cangkir', 'celana', 'cincin', 'cobek', 'cangkul', 'cat', 'charger',
    'dompet', 'dasi', 'dadu', 'drum', 'dispenser',
    'ember', 'engsel', 'earphone',
    'foto', 'flashdisk', 'folder', 'filter',
    'gelas', 'gunting', 'gitar', 'guling', 'gembok', 'garpu', 'gayung', 'gorden', 'gantungan', 'gerobak',
    'handuk', 'helm', 'hp', 'hanger', 'headset',
    'ikat pinggang', 'ink', 'isolasi', 'inhaler',
    'jam', 'jam tangan', 'jaket', 'jarum', 'jendela', 'jaring', 'jas', 'jepit',
    'kursi', 'kunci', 'kacamata', 'kasur', 'kompor', 'kipas', 'kertas', 'kabel', 'kamera', 'kalkulator', 'karpet', 'koper', 'komputer', 'kulkas', 'kain', 'kalender', 'kalung', 'kaos', 'kartu', 'kemoceng', 'kotak', 'kuali',
    'lampu', 'laptop', 'lemari', 'lilin', 'lem', 'lensa', 'lonceng', 'lakban', 'laci', 'layang layang',
    'meja', 'mesin cuci', 'masker', 'mangkok', 'mangkuk', 'mic', 'mikrofon', 'modem', 'monitor', 'mouse', 'majalah', 'matras',
    'nampan', 'notes', 'novel',
    'obeng', 'oven', 'obor', 'odol',
    'pulpen', 'pensil', 'piring', 'pintu', 'payung', 'pisau', 'panci', 'papan', 'penggaris', 'penghapus', 'paku', 'palu', 'parfum', 'peci', 'piano', 'pita', 'plastik', 'ponsel', 'pot', 'proyektor',
    'quran',
    'rak', 'radio', 'ransel', 'rantai', 'remote', 'remot', 'roda', 'rok', 'robot',
    'sapu', 'sendok', 'sepatu', 'sandal', 'selimut', 'sisir', 'sabun', 'sikat', 'senter', 'setrika', 'sofa', 'spidol', 'speaker', 'stiker', 'stopkontak', 'sumpit', 'sarung', 'sprei',
    'tas', 'topi', 'tisu', 'telepon', 'televisi', 'tv', 'tikar', 'tali', 'termos', 'teko', 'tang', 'tangga', 'tablet', 'tinta', 'timbangan', 'tong', 'toples', 'teropong',
    'uang', 'ulekan', 'ukulele', 'usb',
    'vas', 'vandel', 'ventilator',
    'wajan', 'wadah', 'weker', 'wastafel', 'wayang', 'wig',
    'xilofon',
    'yoyo',
    'zipper',
  ],
  profesi: [
    'arsitek', 'akuntan', 'aktor', 'aktris', 'apoteker', 'atlet', 'astronot', 'animator', 'advokat', 'analis', 'auditor',
    'bidan', 'barista', 'bartender', 'blogger', 'buruh', 'bankir', 'biolog',
    'chef', 'camat',
    'dokter', 'dosen', 'desainer', 'dalang', 'detektif', 'diplomat', 'direktur', 'dokter gigi', 'dokter hewan',
    'editor', 'ekonom',
    'fotografer', 'farmasis', 'filsuf', 'fisioterapis',
    'guru', 'gubernur', 'geolog', 'grafis',
    'hakim', 'host', 'humas',
    'insinyur', 'ilustrator', 'ilmuwan', 'imam', 'influencer',
    'jaksa', 'jurnalis', 'juru masak', 'juru bicara', 'joki', 'juri', 'jenderal',
    'koki', 'kasir', 'karyawan', 'konsultan', 'komedian', 'kurir', 'kuli', 'kontraktor', 'komposer', 'konduktor', 'kapten', 'kiper', 'kondektur',
    'lurah', 'lukis', 'librarian',
    'montir', 'masinis', 'manajer', 'menteri', 'model', 'musisi', 'mandor', 'mediator', 'moderator', 'make up artist',
    'nelayan', 'notaris', 'nakhoda', 'narator', 'novelis',
    'operator', 'okulis',
    'polisi', 'pilot', 'petani', 'perawat', 'penulis', 'penyanyi', 'pengacara', 'pedagang', 'pelukis', 'pelayan', 'penjahit', 'pemadam', 'pemadam kebakaran', 'pramugari', 'pramugara', 'programmer', 'programer', 'presiden', 'pendeta', 'penerjemah', 'peneliti', 'psikolog', 'psikiater', 'peternak', 'pustakawan', 'produser', 'presenter', 'pengusaha', 'pegawai',
    'qari',
    'resepsionis', 'reporter', 'rektor',
    'sopir', 'supir', 'satpam', 'sekretaris', 'seniman', 'sutradara', 'suster', 'sales', 'sastrawan', 'sosiolog', 'sejarawan', 'staf', 'selebgram',
    'tentara', 'tukang', 'tukang kayu', 'tukang cukur', 'tukang batu', 'teknisi', 'teller', 'terapis', 'tutor', 'translator', 'trainer',
    'ustaz', 'ustad', 'ustazah', 'usahawan',
    'veteriner', 'videografer', 'vlogger', 'vokalis',
    'wartawan', 'wasit', 'wirausaha', 'wiraswasta', 'wali kota', 'wakil',
    'youtuber',
    'zoolog',
  ],
  tanaman: [
    'anggrek', 'alang alang', 'aren', 'akasia', 'asam', 'adas', 'artichoke',
    'bayam', 'brokoli', 'bawang', 'bawang merah', 'bawang putih', 'buncis', 'bambu', 'beringin', 'bakau', 'bougenville', 'bugenvil', 'bunga matahari',
    'cabai', 'cabe', 'cemara', 'cengkeh', 'cempaka', 'caisin',
    'daun bawang', 'daun singkong', 'daun pepaya', 'dahlia', 'delima',
    'eceng gondok', 'edelweis', 'enau',
    'flamboyan',
    'genjer', 'gandum', 'gambir', 'ginseng',
    'hortensia', 'herbal',
    'ilalang', 'indigo',
    'jagung', 'jahe', 'jamur', 'jati', 'jengkol', 'jinten', 'jarak',
    'kangkung', 'kubis', 'kol', 'kentang', 'kacang', 'kacang panjang', 'kacang tanah', 'kacang hijau', 'kembang kol', 'kaktus', 'kamomil', 'kamboja', 'kapas', 'kapuk', 'karet', 'keladi', 'kelor', 'kemangi', 'kencur', 'kenikir', 'ketela', 'ketimun', 'ketumbar', 'kopi', 'kunyit', 'kucai', 'kumis kucing', 'krisan',
    'labu', 'lobak', 'lengkuas', 'lidah buaya', 'lavender', 'lilia', 'lili', 'lotus', 'lumut', 'lada', 'lamtoro',
    'mawar', 'melati', 'mahoni', 'mangrove', 'melinjo', 'mentimun', 'meranti', 'merica', 'mint', 'murbai',
    'nipah', 'nilam',
    'oyong', 'okra', 'oregano', 'orok orok',
    'padi', 'pakis', 'pakcoy', 'pare', 'paria', 'paprika', 'pandan', 'palem', 'pinus', 'petai', 'pete', 'pepaya', 'pisang', 'pohon', 'pulai', 'puring',
    'quinoa',
    'rumput', 'rotan', 'rebung', 'rosemary', 'rosela', 'raflesia', 'randu', 'rempah',
    'sawi', 'selada', 'seledri', 'singkong', 'serai', 'sereh', 'sakura', 'salam', 'sambiloto', 'sawit', 'sengon', 'sirih', 'soya', 'sorgum', 'suji', 'suplir',
    'terong', 'terung', 'tomat', 'timun', 'tauge', 'toge', 'talas', 'tebu', 'teh', 'tembakau', 'temulawak', 'teratai', 'tulip', 'trembesi',
    'ubi', 'ubi jalar', 'ubi kayu', 'ulin',
    'vanili', 'venus',
    'wortel', 'waluh', 'waru', 'wijen', 'wijayakusuma',
    'yucca',
    'zaitun', 'zucchini',
  ],
  transportasi: [
    'angkot', 'ambulans', 'andongan', 'andong', 'atv',
    'bus', 'bis', 'becak', 'bemo', 'bajaj', 'bentor', 'balon udara', 'boat',
    'cidomo', 'cikar', 'container',
    'delman', 'dokar', 'drone',
    'ekspres', 'eskalator',
    'feri', 'ferry', 'forklift',
    'gerobak', 'gondola', 'getek',
    'helikopter', 'hovercraft',
    'isuzu',
    'jet', 'jet ski', 'jeep', 'jip', 'jukung',
    'kereta', 'kereta api', 'kapal', 'kapal laut', 'kapal selam', 'kapal feri', 'kapal pesiar', 'krl', 'kano', 'kayak', 'kuda', 'komuter', 'kargo',
    'lrt', 'limosin', 'lokomotif', 'lift',
    'mobil', 'motor', 'mrt', 'metro', 'minibus', 'moge', 'monorel', 'mikrolet',
    'ojek', 'ojol', 'onthel', 'oplet',
    'pesawat', 'perahu', 'pikap', 'pickup', 'pinisi', 'pedati', 'paralayar',
    'rakit', 'roket', 'rover',
    'sepeda', 'sepeda motor', 'skuter', 'sampan', 'sekoci', 'sedan', 'suv', 'speedboat', 'skateboard', 'segway', 'subway', 'shuttle',
    'truk', 'taksi', 'taxi', 'trem', 'traktor', 'tank', 'tanker', 'tongkang', 'tronton', 'transjakarta', 'tuktuk',
    'unta', 'ultralight',
    'vespa', 'van',
    'wagon',
    'yacht',
    'zeppelin',
  ],
  olahraga: [
    'atletik', 'angkat besi', 'anggar', 'aerobik', 'arung jeram',
    'badminton', 'bulu tangkis', 'bulutangkis', 'basket', 'bola basket', 'bola voli', 'baseball', 'bisbol', 'biliar', 'bowling', 'balap', 'balap motor', 'balap sepeda', 'balap mobil', 'berkuda', 'berenang', 'boxing', 'bela diri',
    'catur', 'cricket', 'curling', 'canoeing', 'cycling',
    'dayung', 'diving', 'dart', 'drift', 'drifting',
    'esport', 'esports', 'equestrian',
    'futsal', 'fitness', 'fitnes', 'fencing', 'football',
    'golf', 'gulat', 'gym', 'gymnastic',
    'hoki', 'handball', 'hiking', 'hapkido',
    'ice skating', 'ironman',
    'judo', 'joging', 'jogging', 'jiujitsu', 'jujitsu', 'jalan cepat',
    'karate', 'kungfu', 'kriket', 'kayak', 'kempo', 'kickboxing', 'kuda',
    'lari', 'lompat jauh', 'lompat tinggi', 'lompat galah', 'lempar lembing', 'lempar cakram', 'loncat indah', 'layar',
    'maraton', 'marathon', 'menembak', 'memanah', 'muay thai', 'motocross', 'motogp', 'mendaki',
    'netball', 'nyelam',
    'otomotif', 'orienteering',
    'panahan', 'pencak silat', 'polo', 'polo air', 'panjat tebing', 'parkour', 'pilates', 'pingpong', 'paralayar', 'paralayang', 'petanque', 'padel', 'pelari',
    'rugbi', 'rugby', 'renang', 'rafting', 'rally', 'reli', 'road race',
    'sepak bola', 'sepakbola', 'sepak takraw', 'senam', 'selancar', 'selam', 'silat', 'ski', 'squash', 'softball', 'sofbol', 'skateboard', 'skating', 'snorkeling', 'sprint', 'sumo', 'surfing', 'sepeda',
    'tenis', 'tenis meja', 'tinju', 'taekwondo', 'takraw', 'triatlon', 'tarung derajat', 'tolak peluru', 'trampolin', 'terjun payung', 'trail run',
    'ulamar', 'ultimate frisbee',
    'voli', 'voli pantai', 'volleyball',
    'wushu', 'water polo', 'windsurfing', 'wrestling',
    'yoga', 'yachting',
    'zumba',
  ],
};

export function normalizeAbcAnswer(raw: string): string {
  return normalizeComparableText(raw);
}

export function isValidAbcFormat(raw: string): boolean {
  const clean = normalizeAbcAnswer(raw);
  if (clean.length < 2 || clean.length > 40) return false;
  if (!/^[a-z]+(?:\s+[a-z]+){0,2}$/.test(clean)) return false;
  // Must contain at least one vowel and not 4 identical chars in a row
  if (!/[aiueo]/.test(clean)) return false;
  if (/(.)\1\1\1/.test(clean)) return false;
  return true;
}

export function checkLocalCategoryAnswer(
  categoryId: string,
  answer: string,
): boolean {
  const bank = ABC_LOCAL_CATEGORY_BANK[categoryId];
  if (!bank) return false;
  const clean = normalizeAbcAnswer(answer);
  if (!clean) return false;
  return bank.some((entry) => normalizeAbcAnswer(entry) === clean);
}

export function calculateLetterFromFingers(
  fingers: Readonly<Record<string, number>>,
  rng: () => number = Math.random,
): { totalFingers: number; letter: string; usedRandomFallback: boolean } {
  const values = Object.values(fingers).filter(
    (v) => Number.isInteger(v) && v >= ABC_MIN_FINGERS && v <= ABC_MAX_FINGERS,
  );
  if (values.length === 0) {
    const fallbackTotal = Math.floor(rng() * ABC_ALPHABET.length) + 1;
    return {
      totalFingers: fallbackTotal,
      letter: ABC_ALPHABET[(fallbackTotal - 1) % ABC_ALPHABET.length],
      usedRandomFallback: true,
    };
  }
  const totalFingers = values.reduce((sum, n) => sum + n, 0);
  const letter = ABC_ALPHABET[(totalFingers - 1) % ABC_ALPHABET.length];
  return { totalFingers, letter, usedRandomFallback: false };
}

export function pickRandomAbcLetter(
  categoryId: string,
  usedLetters: readonly string[] = [],
  rng: () => number = Math.random,
): string {
  const usedSet = new Set(usedLetters.map((l) => l.toUpperCase()));
  const bank = ABC_LOCAL_CATEGORY_BANK[categoryId] ?? [];
  const bankLetters = new Set(
    bank
      .map((w) => normalizeAbcAnswer(w).charAt(0).toUpperCase())
      .filter((ch) => ABC_ALPHABET.includes(ch)),
  );

  // Exclude ultra-scarce letters Q/X in random mode unless exhausted
  const comfortable = Array.from(bankLetters).filter(
    (ch) => !usedSet.has(ch) && ch !== 'Q' && ch !== 'X',
  );
  if (comfortable.length > 0) {
    return comfortable[Math.floor(rng() * comfortable.length)];
  }
  const anyUnused = ABC_ALPHABET.split('').filter((ch) => !usedSet.has(ch));
  if (anyUnused.length > 0) {
    return anyUnused[Math.floor(rng() * anyUnused.length)];
  }
  return ABC_ALPHABET[Math.floor(rng() * ABC_ALPHABET.length)];
}

export function pickLocalBotAbcAnswer(
  categoryId: string,
  letter: string,
  rng: () => number = Math.random,
): string | null {
  const bank = ABC_LOCAL_CATEGORY_BANK[categoryId] ?? [];
  const target = letter.toLowerCase();
  const candidates = bank.filter(
    (item) => normalizeAbcAnswer(item).startsWith(target),
  );
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}

export function createAbcLobby(
  chatJid: string,
  hostJid: string,
  hostName: string,
  roundsOverride?: number,
  now = Date.now(),
  initialRules?: Partial<AbcRules>,
): AbcSession {
  const baseRules = getEffectiveAbcRules(initialRules);
  const rules =
    roundsOverride !== undefined
      ? updateAbcRules(baseRules, { rounds: roundsOverride })
      : baseRules;

  return {
    chatJid,
    hostJid,
    phase: 'LOBBY',
    players: [
      {
        jid: hostJid,
        name: hostName,
        isBot: false,
        score: 0,
        validAnswers: 0,
        uniqueAnswers: 0,
      },
    ],
    currentRound: 0,
    totalRounds: rules.rounds,
    categories: [],
    currentCategory: null,
    currentLetter: '',
    usedLetters: [],
    fingers: {},
    submissions: {},
    rules,
    createdAt: now,
    updatedAt: now,
    isProcessing: false,
  };
}

export function joinAbcLobby(
  session: AbcSession,
  jid: string,
  name: string,
  isBot = false,
  now = Date.now(),
): AbcSession {
  if (session.phase !== 'LOBBY') {
    throw new AbcEngineError('INVALID_PHASE');
  }
  if (session.players.some((p) => p.jid === jid)) {
    throw new AbcEngineError('ALREADY_JOINED');
  }
  if (session.players.length >= ABC_MAX_PLAYERS) {
    throw new AbcEngineError('ROOM_FULL');
  }
  return {
    ...session,
    players: [
      ...session.players,
      {
        jid,
        name,
        isBot,
        score: 0,
        validAnswers: 0,
        uniqueAnswers: 0,
      },
    ],
    updatedAt: now,
  };
}

export function leaveAbcLobby(
  session: AbcSession,
  jid: string,
  now = Date.now(),
): { session: AbcSession; dissolved: boolean } {
  if (session.phase !== 'LOBBY') {
    throw new AbcEngineError('INVALID_PHASE');
  }
  if (!session.players.some((p) => p.jid === jid)) {
    throw new AbcEngineError('PLAYER_NOT_FOUND');
  }

  const remaining = session.players.filter((p) => p.jid !== jid);
  const remainingHumans = remaining.filter((p) => !p.isBot);
  if (remainingHumans.length === 0) {
    return {
      session: { ...session, players: [], updatedAt: now },
      dissolved: true,
    };
  }
  const nextHost =
    session.hostJid === jid ? remainingHumans[0].jid : session.hostJid;
  return {
    session: {
      ...session,
      hostJid: nextHost,
      players: remaining,
      updatedAt: now,
    },
    dissolved: false,
  };
}

export function addAbcBots(
  session: AbcSession,
  count: number,
  now = Date.now(),
): { session: AbcSession; addedNames: string[] } {
  if (session.phase !== 'LOBBY') {
    throw new AbcEngineError('INVALID_PHASE');
  }

  let current = session;
  const addedNames: string[] = [];
  const usedNames = new Set(session.players.map((p) => p.name));

  for (let i = 0; i < count; i++) {
    if (current.players.length >= ABC_MAX_PLAYERS) break;
    const baseName =
      BOT_NAMES.find((n) => !usedNames.has(n)) ??
      `Bot Abjad ${current.players.length + 1}`;
    usedNames.add(baseName);
    const botNum =
      current.players.filter((p) => p.isBot).length + 1 + addedNames.length;
    const botJid = `${BOT_JID_PREFIX}abc_${botNum}_${now % 10000}`;
    current = joinAbcLobby(current, botJid, baseName, true, now);
    addedNames.push(baseName);
  }

  return { session: current, addedNames };
}

export function removeAbcBot(
  session: AbcSession,
  now = Date.now(),
): { session: AbcSession; removedName?: string } {
  if (session.phase !== 'LOBBY') {
    throw new AbcEngineError('INVALID_PHASE');
  }

  const botIndex = [...session.players].reverse().findIndex((p) => p.isBot);
  if (botIndex === -1) {
    return { session };
  }
  const actualIndex = session.players.length - 1 - botIndex;
  const removed = session.players[actualIndex];
  const remaining = session.players.filter((_, idx) => idx !== actualIndex);

  return {
    session: { ...session, players: remaining, updatedAt: now },
    removedName: removed.name,
  };
}

export function startAbcGame(
  session: AbcSession,
  rng: () => number = Math.random,
  now = Date.now(),
): AbcSession {
  if (session.phase !== 'LOBBY') {
    throw new AbcEngineError('INVALID_PHASE');
  }
  if (session.players.length < ABC_MIN_PLAYERS) {
    throw new AbcEngineError('NOT_ENOUGH_PLAYERS');
  }

  const rules = getEffectiveAbcRules(session);
  const shuffledCats = shuffleArray(ABC_CATEGORIES, rng);
  const categories: AbcCategory[] = [];
  for (let i = 0; i < rules.rounds; i++) {
    categories.push(shuffledCats[i % shuffledCats.length]);
  }

  const initialized: AbcSession = {
    ...session,
    players: session.players.map((p) => ({
      ...p,
      score: 0,
      validAnswers: 0,
      uniqueAnswers: 0,
    })),
    currentRound: 0,
    totalRounds: rules.rounds,
    categories,
    currentCategory: null,
    currentLetter: '',
    usedLetters: [],
    fingers: {},
    submissions: {},
    rules,
    updatedAt: now,
  };

  return beginNextAbcRound(initialized, rng, now);
}

/**
 * Transitions the session into the next round (either FINGER_PHASE or ANSWER_PHASE).
 */
export function beginNextAbcRound(
  session: AbcSession,
  rng: () => number = Math.random,
  now = Date.now(),
): AbcSession {
  const nextRound = session.currentRound + 1;
  if (nextRound > session.totalRounds) {
    return {
      ...session,
      phase: 'FINISHED',
      updatedAt: now,
    };
  }

  const category =
    session.categories[nextRound - 1] ??
    ABC_CATEGORIES[(nextRound - 1) % ABC_CATEGORIES.length];

  if (session.rules.letterMode === 'jari') {
    // Bots secretly pick random fingers 1..10 right at the start of the finger phase
    const botFingers: Record<string, number> = {};
    for (const p of session.players) {
      if (p.isBot) {
        botFingers[p.jid] =
          Math.floor(rng() * (ABC_MAX_FINGERS - ABC_MIN_FINGERS + 1)) +
          ABC_MIN_FINGERS;
      }
    }
    return {
      ...session,
      phase: 'FINGER_PHASE',
      currentRound: nextRound,
      currentCategory: category,
      currentLetter: '',
      fingers: botFingers,
      submissions: {},
      updatedAt: now,
    };
  }

  const letter = pickRandomAbcLetter(category.id, session.usedLetters, rng);
  return {
    ...session,
    phase: 'ANSWER_PHASE',
    currentRound: nextRound,
    currentCategory: category,
    currentLetter: letter,
    usedLetters: [...session.usedLetters, letter],
    fingers: {},
    submissions: {},
    updatedAt: now,
  };
}

export function submitAbcFinger(
  session: AbcSession,
  playerJid: string,
  count: number,
  now = Date.now(),
): { session: AbcSession; allHumansSubmitted: boolean } {
  if (session.phase !== 'FINGER_PHASE') {
    throw new AbcEngineError('INVALID_PHASE');
  }
  if (!session.players.some((p) => p.jid === playerJid)) {
    throw new AbcEngineError('PLAYER_NOT_FOUND');
  }
  if (
    !Number.isInteger(count) ||
    count < ABC_MIN_FINGERS ||
    count > ABC_MAX_FINGERS
  ) {
    throw new AbcEngineError('INVALID_FINGER_COUNT');
  }
  if (session.fingers[playerJid] !== undefined) {
    throw new AbcEngineError('ALREADY_SUBMITTED_FINGER');
  }

  const nextFingers = {
    ...session.fingers,
    [playerJid]: count,
  };
  const nextSession: AbcSession = {
    ...session,
    fingers: nextFingers,
    updatedAt: now,
  };

  const humans = nextSession.players.filter((p) => !p.isBot);
  const allHumansSubmitted =
    humans.length > 0 && humans.every((h) => nextFingers[h.jid] !== undefined);

  return { session: nextSession, allHumansSubmitted };
}

export function resolveAbcFingerPhase(
  session: AbcSession,
  rng: () => number = Math.random,
  now = Date.now(),
): {
  session: AbcSession;
  totalFingers: number;
  letter: string;
  usedRandomFallback: boolean;
  fingerEntries: Array<{ name: string; isBot: boolean; count: number }>;
} {
  if (session.phase !== 'FINGER_PHASE') {
    throw new AbcEngineError('INVALID_PHASE');
  }

  const { totalFingers, letter, usedRandomFallback } =
    calculateLetterFromFingers(session.fingers, rng);

  const fingerEntries = session.players
    .filter((p) => session.fingers[p.jid] !== undefined)
    .map((p) => ({
      name: p.name,
      isBot: p.isBot,
      count: session.fingers[p.jid],
    }));

  const nextSession: AbcSession = {
    ...session,
    phase: 'ANSWER_PHASE',
    currentLetter: letter,
    usedLetters: [...session.usedLetters, letter],
    submissions: {},
    updatedAt: now,
  };

  return {
    session: nextSession,
    totalFingers,
    letter,
    usedRandomFallback,
    fingerEntries,
  };
}

export function submitAbcAnswer(
  session: AbcSession,
  playerJid: string,
  rawAnswer: string,
  now = Date.now(),
): {
  session: AbcSession;
  submission: AbcRoundSubmission;
  allHumansAnswered: boolean;
} {
  if (session.phase !== 'ANSWER_PHASE') {
    throw new AbcEngineError('INVALID_PHASE');
  }
  const player = session.players.find((p) => p.jid === playerJid);
  if (!player) {
    throw new AbcEngineError('PLAYER_NOT_FOUND');
  }
  if (session.submissions[playerJid]) {
    throw new AbcEngineError('ALREADY_ANSWERED');
  }

  if (!isValidAbcFormat(rawAnswer)) {
    throw new AbcEngineError('INVALID_ANSWER_FORMAT');
  }

  const normalizedAnswer = normalizeAbcAnswer(rawAnswer);
  if (!normalizedAnswer.startsWith(session.currentLetter.toLowerCase())) {
    throw new AbcEngineError('WRONG_INITIAL_LETTER');
  }

  const submission: AbcRoundSubmission = {
    playerJid: player.jid,
    playerName: player.name,
    isBot: player.isBot,
    rawAnswer: rawAnswer.trim(),
    normalizedAnswer,
    submittedAt: now,
  };

  const nextSubmissions = {
    ...session.submissions,
    [playerJid]: submission,
  };
  const nextSession: AbcSession = {
    ...session,
    submissions: nextSubmissions,
    updatedAt: now,
  };

  const humans = nextSession.players.filter((p) => !p.isBot);
  const allHumansAnswered =
    humans.length > 0 && humans.every((h) => Boolean(nextSubmissions[h.jid]));

  return { session: nextSession, submission, allHumansAnswered };
}

export function scoreAbcRoundSubmissions(
  submissions: readonly AbcRoundSubmission[],
  verdicts: Readonly<Record<string, { valid: boolean; reason?: string }>>,
): AbcEvaluatedAnswer[] {
  const validCounts = new Map<string, number>();
  for (const sub of submissions) {
    const verdict = verdicts[sub.playerJid];
    if (verdict?.valid) {
      validCounts.set(
        sub.normalizedAnswer,
        (validCounts.get(sub.normalizedAnswer) ?? 0) + 1,
      );
    }
  }

  return submissions.map((sub) => {
    const verdict = verdicts[sub.playerJid] ?? { valid: false };
    if (!verdict.valid) {
      return {
        playerJid: sub.playerJid,
        playerName: sub.playerName,
        isBot: sub.isBot,
        answer: sub.rawAnswer,
        valid: false,
        unique: false,
        points: 0,
        reason: verdict.reason,
      };
    }
    const isUnique = (validCounts.get(sub.normalizedAnswer) ?? 0) === 1;
    return {
      playerJid: sub.playerJid,
      playerName: sub.playerName,
      isBot: sub.isBot,
      answer: sub.rawAnswer,
      valid: true,
      unique: isUnique,
      points: isUnique ? ABC_UNIQUE_POINTS : ABC_DUPLICATE_POINTS,
    };
  });
}

export function applyAbcRoundResults(
  session: AbcSession,
  evaluated: readonly AbcEvaluatedAnswer[],
  now = Date.now(),
): { session: AbcSession; finished: boolean } {
  const evalMap = new Map(evaluated.map((e) => [e.playerJid, e]));

  const updatedPlayers = session.players.map((p) => {
    const res = evalMap.get(p.jid);
    if (!res) return p;
    return {
      ...p,
      score: p.score + res.points,
      validAnswers: p.validAnswers + (res.valid ? 1 : 0),
      uniqueAnswers: p.uniqueAnswers + (res.valid && res.unique ? 1 : 0),
    };
  });

  const finished = session.currentRound >= session.totalRounds;
  return {
    session: {
      ...session,
      phase: finished ? 'FINISHED' : 'BETWEEN_ROUNDS',
      players: updatedPlayers,
      updatedAt: now,
    },
    finished,
  };
}

export function getAbcStandings(session: AbcSession): AbcPlayer[] {
  return [...session.players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.uniqueAnswers !== a.uniqueAnswers) {
      return b.uniqueAnswers - a.uniqueAnswers;
    }
    return b.validAnswers - a.validAnswers || a.name.localeCompare(b.name);
  });
}
