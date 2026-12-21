import { BOT_JID_PREFIX } from '../../core/botIdentity.js';
import { shuffleArray } from '../../core/utils.js';
import type {
  SambungKataChainMode,
  SambungKataPlayer,
  SambungKataRules,
  SambungKataSession,
  SambungKataValidationMode,
} from './types.js';

export const SK_MIN_PLAYERS = 2;
export const SK_MAX_PLAYERS = 10;
export const SK_BASE_POINTS = 10;
export const SK_LONG_WORD_BONUS = 5;
export const SK_LONG_WORD_THRESHOLD = 6;
export const SK_WINNER_BONUS = 50;
export const SK_MAX_CONSECUTIVE_FAILURES_BEFORE_RESET = 2;

export const DEFAULT_SAMBUNG_KATA_RULES: Readonly<SambungKataRules> = {
  lives: 2,
  turnTimeoutSec: 25,
  chainMode: '1huruf',
  minWordLength: 3,
  validation: 'ketat',
};

export function getEffectiveSambungKataRules(
  source?: Partial<SambungKataRules> | Pick<SambungKataSession, 'rules'> | null,
): SambungKataRules {
  const partial: Partial<SambungKataRules> =
    source && 'rules' in source
      ? (source.rules ?? {})
      : ((source as Partial<SambungKataRules> | null) ?? {});
  const lives =
    typeof partial.lives === 'number' &&
    Number.isInteger(partial.lives) &&
    partial.lives >= 1 &&
    partial.lives <= 5
      ? partial.lives
      : DEFAULT_SAMBUNG_KATA_RULES.lives;
  const turnTimeoutSec =
    typeof partial.turnTimeoutSec === 'number' &&
    Number.isInteger(partial.turnTimeoutSec) &&
    partial.turnTimeoutSec >= 10 &&
    partial.turnTimeoutSec <= 60
      ? partial.turnTimeoutSec
      : DEFAULT_SAMBUNG_KATA_RULES.turnTimeoutSec;
  const chainMode: SambungKataChainMode =
    partial.chainMode === '2huruf' ? '2huruf' : '1huruf';
  const rawMinLen =
    typeof partial.minWordLength === 'number' &&
    Number.isInteger(partial.minWordLength) &&
    partial.minWordLength >= 2 &&
    partial.minWordLength <= 6
      ? partial.minWordLength
      : DEFAULT_SAMBUNG_KATA_RULES.minWordLength;
  const minWordLength =
    chainMode === '2huruf' ? Math.max(3, rawMinLen) : rawMinLen;
  const validation: SambungKataValidationMode =
    partial.validation === 'santai' ? 'santai' : 'ketat';
  return { lives, turnTimeoutSec, chainMode, minWordLength, validation };
}

export function updateSambungKataRules(
  current: SambungKataRules,
  patch: Partial<SambungKataRules>,
): SambungKataRules {
  return getEffectiveSambungKataRules({ ...current, ...patch });
}

export type SambungKataErrorCode =
  | 'INVALID_PHASE'
  | 'ALREADY_JOINED'
  | 'ROOM_FULL'
  | 'NOT_ENOUGH_PLAYERS'
  | 'PLAYER_NOT_FOUND'
  | 'NOT_YOUR_TURN'
  | 'PLAYER_ELIMINATED';

export class SambungKataEngineError extends Error {
  readonly code: SambungKataErrorCode;

  constructor(code: SambungKataErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'SambungKataEngineError';
    this.code = code;
  }
}

const BOT_NAMES = [
  'Bot Kamus',
  'Bot Kata',
  'Bot Sastra',
  'Bot Aksara',
  'Bot Pujangga',
] as const;

/**
 * Curated offline Indonesian word bank covering A–Z and common 2-letter prefixes.
 * Used for starter words, instant local validation, and offline Bot AI turns.
 */
export const INDONESIAN_WORD_BANK: readonly string[] = [
  // A
  'abang', 'abu', 'acara', 'adat', 'adik', 'adil', 'agama', 'agar', 'air', 'ajar',
  'akal', 'akar', 'akhir', 'aksi', 'aktif', 'aku', 'alam', 'alamat', 'alami', 'alasan',
  'alat', 'aliran', 'aman', 'ambil', 'anak', 'analisis', 'ancaman', 'aneh', 'angin', 'angka',
  'angkat', 'angsa', 'anjing', 'antar', 'antara', 'anting', 'apel', 'api', 'apotek', 'arah',
  'arang', 'arena', 'arti', 'artikel', 'arus', 'asal', 'asam', 'asap', 'asin', 'asli',
  'asrama', 'atap', 'atas', 'atau', 'atlet', 'aturan', 'awal', 'awan', 'awas', 'ayah',
  'ayam', 'ayunan',
  // B
  'baca', 'badai', 'badan', 'badak', 'bagai', 'bagian', 'bagus', 'bahagia', 'bahan', 'bahasa',
  'bahaya', 'bahu', 'baik', 'baja', 'bajak', 'baju', 'bakar', 'bakat', 'bakmi', 'bakso',
  'balai', 'balap', 'balas', 'balok', 'balon', 'bambu', 'bandara', 'banding', 'bangga', 'bangku',
  'bangsa', 'bangun', 'banjir', 'bantal', 'bantu', 'banyak', 'bapak', 'bara', 'barang', 'barat',
  'baris', 'baru', 'basah', 'basi', 'baskom', 'bata', 'batang', 'batas', 'batik', 'batu',
  'batuk', 'bawa', 'bawah', 'bawang', 'bayam', 'bayang', 'bayar', 'bayi', 'beban', 'bebas',
  'bebek', 'beda', 'bedak', 'bedug', 'bekal', 'bekas', 'bekerja', 'bela', 'belajar', 'belakang',
  'belalang', 'belanja', 'beli', 'belimbing', 'belok', 'belum', 'benang', 'benar', 'bencana', 'benci',
  'benda', 'bendera', 'bengkel', 'benih', 'bening', 'bentuk', 'benua', 'berani', 'beras', 'berat',
  'berita', 'berkah', 'berkat', 'berlian', 'bersih', 'beruang', 'besar', 'besi', 'besok', 'betis',
  'betul', 'biaya', 'bibir', 'bibit', 'bicara', 'bidang', 'bijak', 'biji', 'bikin', 'bilang',
  'bilik', 'bimbang', 'bina', 'binatang', 'bingkai', 'bingung', 'bintang', 'biola', 'bioskop', 'biru',
  'bisa', 'bisik', 'bising', 'bisnis', 'biskuit', 'blok', 'bocah', 'bocor', 'bodoh', 'bohong',
  'bola', 'boleh', 'bolu', 'boneka', 'bongkar', 'bonus', 'boros', 'bosan', 'botak', 'botol',
  'buah', 'buai', 'buang', 'buas', 'buat', 'buaya', 'bubar', 'bubuk', 'bubur', 'budak',
  'budaya', 'budi', 'buka', 'bukan', 'bukit', 'bukti', 'buku', 'bulan', 'bulat', 'bulu',
  'bumbu', 'bumi', 'bunda', 'bundar', 'bunga', 'bungkus', 'bunglon', 'bunuh', 'bunyi', 'bupati',
  'buram', 'buru', 'buruh', 'buruk', 'burung', 'busa', 'busuk', 'busur', 'buta', 'butir',
  'butuh', 'buyar',
  // C
  'cabai', 'cabang', 'cabut', 'cacat', 'cacing', 'cadang', 'cagar', 'cahaya', 'cair', 'cakap',
  'cakar', 'cakram', 'calon', 'camat', 'campak', 'campur', 'canda', 'candi', 'canggih', 'cangkir',
  'cangkul', 'cantik', 'capai', 'capek', 'capung', 'cara', 'cari', 'catatan', 'catur', 'cawan',
  'cebok', 'cegah', 'cekak', 'cekat', 'celah', 'celaka', 'celana', 'celup', 'cemara', 'cemas',
  'cemburu', 'cemerlang', 'cempaka', 'cenderung', 'cendol', 'cengkeh', 'cepat', 'ceper', 'cerah', 'cerai',
  'ceramah', 'cerdas', 'cerdik', 'ceria', 'cerita', 'cermat', 'cermin', 'cetak', 'cicak', 'cicil',
  'cinta', 'cipta', 'ciri', 'cita', 'citra', 'cium', 'coba', 'cobek', 'cocok', 'cokelat',
  'coklat', 'colok', 'contoh', 'copot', 'corak', 'coret', 'cuaca', 'cubit', 'cuci', 'cucu',
  'cuka', 'cukup', 'cukur', 'culik', 'cuma', 'cumi', 'curah', 'curam', 'curang', 'curiga',
  'cuti',
  // D
  'dada', 'dadar', 'dadu', 'daerah', 'daftar', 'dagang', 'daging', 'dagu', 'dahan', 'dahi',
  'dahsyat', 'dahulu', 'daki', 'dalam', 'dalang', 'dalih', 'damai', 'damar', 'dampak', 'danau',
  'dandan', 'dangkal', 'dangdut', 'dapat', 'dapur', 'dara', 'darah', 'darat', 'dari', 'darma',
  'dasar', 'dasi', 'data', 'datang', 'datar', 'daun', 'daur', 'daya', 'dayung', 'debar',
  'debat', 'debu', 'dedak', 'dekat', 'dekor', 'delapan', 'delima', 'delman', 'demam', 'demi',
  'denda', 'dendam', 'dendeng', 'dengan', 'dengar', 'dengki', 'dengkur', 'denyut', 'depan', 'derajat',
  'deras', 'deret', 'derita', 'derma', 'dermaga', 'desa', 'desain', 'desak', 'desir', 'detail',
  'detak', 'detik', 'dewa', 'dewan', 'dewasa', 'dewi', 'diam', 'diare', 'didik', 'didih',
  'diet', 'digital', 'dikit', 'diktat', 'dinas', 'dinding', 'dingin', 'dini', 'dinosaurus', 'diri',
  'diskon', 'diskusi', 'doa', 'dobel', 'dobrak', 'dodol', 'dokar', 'dokter', 'dokumen', 'dolar',
  'domba', 'domino', 'dompet', 'donasi', 'donat', 'dongeng', 'donor', 'dorong', 'dosa', 'dosen',
  'dosis', 'drama', 'drum', 'duduk', 'duga', 'duka', 'duku', 'dukun', 'dukung', 'dulang',
  'dulu', 'dunia', 'dupa', 'durasi', 'duri', 'durian', 'dusta', 'dusun', 'duta',
  // E
  'ecer', 'edar', 'edisi', 'edukasi', 'efek', 'efektif', 'egois', 'eja', 'ejek', 'ekor',
  'ekonomi', 'ekspor', 'ekstra', 'elak', 'elang', 'elegan', 'elemen', 'elok', 'elus', 'emak',
  'emas', 'ember', 'embun', 'emosi', 'empat', 'emping', 'empuk', 'enak', 'enam', 'encer',
  'endap', 'energi', 'enggan', 'engkol', 'engsel', 'entah', 'enteng', 'era', 'eram', 'erat',
  'erti', 'esok', 'estetika', 'etika', 'etnis', 'evaluasi',
  // F
  'fajar', 'fakir', 'fakta', 'faktor', 'fakultas', 'famili', 'fana', 'fanatik', 'fantasi', 'farmasi',
  'fase', 'fasih', 'fasilitas', 'fatal', 'fatwa', 'fauna', 'favorit', 'februari', 'fenomena', 'feri',
  'festival', 'fikir', 'fiksi', 'film', 'filosofi', 'filter', 'final', 'finansial', 'firma', 'firman',
  'fisik', 'fisika', 'fitnah', 'fitrah', 'flora', 'fokus', 'folder', 'fondasi', 'formal', 'format',
  'formula', 'forum', 'fosil', 'foto', 'foya', 'frasa', 'frekuensi', 'fungsi', 'futsal',
  // G
  'gabah', 'gabung', 'gabus', 'gada', 'gadai', 'gading', 'gadis', 'gado', 'gaduh', 'gagah',
  'gagak', 'gagal', 'gagang', 'gagasan', 'gajah', 'gaji', 'galah', 'galak', 'galaksi', 'galang',
  'galau', 'galeri', 'gali', 'galon', 'galur', 'gamang', 'gambar', 'gambir', 'gamelan', 'gamis',
  'gampang', 'ganas', 'ganda', 'gandum', 'gang', 'ganggu', 'ganjal', 'ganjar', 'ganjil', 'ganteng',
  'ganti', 'gantung', 'gapai', 'gaple', 'gapura', 'gara', 'garam', 'garang', 'garansi', 'garasi',
  'garda', 'gardu', 'garis', 'garpu', 'garuda', 'garuk', 'gasak', 'gasing', 'gatal', 'gaul',
  'gaun', 'gaung', 'gawai', 'gawang', 'gawat', 'gaya', 'gayung', 'gebrak', 'gedung', 'geger',
  'gejala', 'gejolak', 'gelak', 'gelang', 'gelap', 'gelar', 'gelas', 'gelatik', 'gelegar', 'gelembung',
  'geleng', 'geli', 'geliat', 'gelisah', 'gelombang', 'gelora', 'gelut', 'gema', 'gemar', 'gemas',
  'gembala', 'gembira', 'gembok', 'gembur', 'gemerlap', 'gemetar', 'gempa', 'gempar', 'gempur', 'gemuk',
  'gemuruh', 'genang', 'genap', 'gencat', 'gendang', 'gendong', 'gendut', 'generasi', 'genggam', 'gengsi',
  'genit', 'genius', 'genteng', 'genting', 'geografi', 'gerah', 'gerai', 'gerak', 'geram', 'gerbang',
  'gereja', 'gerhana', 'gerilya', 'gerimis', 'gerobak', 'gerombol', 'gersang', 'gertak', 'gesek', 'geser',
  'gesit', 'getah', 'getar', 'getir', 'getol', 'giat', 'gigi', 'gigih', 'gigit', 'gila',
  'gilas', 'giling', 'gilir', 'gincu', 'ginjal', 'girang', 'giring', 'gitar', 'giwang', 'gizi',
  'global', 'goda', 'godok', 'gokil', 'golok', 'golong', 'gombal', 'goncang', 'gondok', 'gondol',
  'gondrong', 'gong', 'goreng', 'gores', 'gorila', 'gosip', 'gosok', 'gosong', 'gotong', 'goyah',
  'goyang', 'grafik', 'gram', 'granat', 'granit', 'gratis', 'gravitasi', 'griya', 'grosir', 'grup',
  'gubuk', 'guci', 'gudang', 'gudeg', 'gugup', 'gugur', 'gugus', 'gula', 'gulai', 'gulat',
  'guling', 'gulung', 'gumam', 'gumpal', 'guna', 'guncang', 'gundah', 'gundul', 'gunting', 'guntur',
  'gunung', 'gurah', 'gurame', 'gurau', 'gurih', 'gurita', 'guru', 'gurun', 'gusar', 'gusi',
  'gusur', 'guyon', 'guyur',
  // H
  'habis', 'hadang', 'hadap', 'hadiah', 'hadir', 'hafal', 'hajat', 'hajar', 'haji', 'hakim',
  'halal', 'halaman', 'halang', 'halau', 'halilintar', 'haluan', 'halus', 'hama', 'hamba', 'hambar',
  'hambat', 'hambur', 'hamil', 'hampa', 'hampar', 'hampir', 'hancur', 'handal', 'handuk', 'hangat',
  'hangus', 'hantam', 'hantar', 'hantu', 'hanya', 'hanyut', 'hapus', 'haram', 'harap', 'harga',
  'hari', 'harimau', 'harkat', 'harmoni', 'harta', 'haru', 'harum', 'harus', 'hasil', 'hasrat',
  'hasut', 'hati', 'haus', 'hawa', 'hayati', 'hebah', 'hebat', 'heboh', 'hektar', 'hela',
  'helai', 'helikopter', 'helm', 'hemat', 'hembus', 'hempas', 'hendak', 'hening', 'henti', 'heran',
  'herbal', 'hewan', 'hias', 'hiba', 'hibah', 'hibur', 'hidang', 'hidayah', 'hidung', 'hidup',
  'hijab', 'hijau', 'hijrah', 'hikayat', 'hikmah', 'hikmat', 'hilang', 'hilir', 'himbau', 'himpit',
  'himpun', 'hina', 'hindar', 'hingga', 'hinggap', 'hirau', 'hiruk', 'hirup', 'hisap', 'hitam',
  'hitung', 'hobi', 'hoki', 'honor', 'hore', 'horizon', 'hormat', 'hormon', 'horor', 'hotel',
  'hubung', 'hujan', 'hujat', 'hukum', 'hulu', 'huma', 'humanis', 'humor', 'huni', 'hunus',
  'huruf', 'hutan', 'hutang',
  // I
  'ibadah', 'ibarat', 'iblis', 'ibunda', 'icak', 'idam', 'ideal', 'idealis', 'identik', 'idola',
  'igau', 'ijab', 'ijazah', 'ijin', 'ikan', 'ikat', 'ikhlas', 'ikhtiar', 'iklan', 'iklim',
  'ikrar', 'ikut', 'ilahi', 'ilegal', 'ilham', 'ilmiah', 'ilmu', 'ilusi', 'imajinasi', 'imam',
  'iman', 'imbal', 'imbang', 'imbau', 'imbuh', 'imitasi', 'imlek', 'impor', 'impian', 'imun',
  'inap', 'incar', 'inci', 'indah', 'indeks', 'indera', 'indigo', 'individu', 'induk', 'industri',
  'infeksi', 'info', 'informasi', 'infus', 'ingat', 'inggris', 'ingin', 'ingkar', 'ingus', 'inisial',
  'injak', 'injeksi', 'inovasi', 'insaf', 'insan', 'insang', 'insiden', 'insinyur', 'inspirasi', 'instan',
  'instansi', 'insting', 'intan', 'intel', 'intensif', 'interaksi', 'internet', 'inti', 'intip', 'intonasi',
  'intrusi', 'investasi', 'ipar', 'irama', 'iraw', 'irigasi', 'iring', 'iris', 'irit', 'ironi',
  'isap', 'iseng', 'isian', 'islam', 'isolasi', 'istana', 'istilah', 'istimewa', 'istirahat', 'istri',
  'isyarat', 'itik', 'itung', 'iuran', 'izin',
  // J
  'jabat', 'jabel', 'jabrik', 'jabu', 'jadwal', 'jaga', 'jagal', 'jagat', 'jago', 'jagoan',
  'jagung', 'jahanam', 'jahat', 'jahe', 'jahil', 'jahit', 'jaja', 'jajah', 'jajan', 'jajar',
  'jaka', 'jaket', 'jaksa', 'jala', 'jalan', 'jalang', 'jalar', 'jalin', 'jalur', 'jamak',
  'jaman', 'jambak', 'jamban', 'jambore', 'jambu', 'jambul', 'jamin', 'jampi', 'jamu', 'jamur',
  'janda', 'jangan', 'janggal', 'janggut', 'jangka', 'jangkar', 'jangkau', 'jangkrik', 'jangkung', 'janin',
  'janji', 'jantan', 'jantung', 'januari', 'jara', 'jarak', 'jarang', 'jari', 'jaring', 'jarum',
  'jasa', 'jasad', 'jasmani', 'jatah', 'jati', 'jatuh', 'jauh', 'jawa', 'jawab', 'jaya',
  'jebak', 'jeblos', 'jebol', 'jeda', 'jegal', 'jejak', 'jejal', 'jejer', 'jelaga', 'jelajah',
  'jelang', 'jelas', 'jelata', 'jelek', 'jelita', 'jelma', 'jemari', 'jembatan', 'jempol', 'jemput',
  'jemu', 'jemur', 'jenaka', 'jenazah', 'jendela', 'jenderal', 'jenggot', 'jengkal', 'jengkel', 'jengkol',
  'jenguk', 'jenis', 'jenius', 'jenjang', 'jentera', 'jentik', 'jenuh', 'jepit', 'jepret', 'jera',
  'jerami', 'jerapah', 'jerat', 'jerawat', 'jerih', 'jering', 'jerit', 'jernih', 'jeruk', 'jeruji',
  'jerumus', 'jibaku', 'jidal', 'jihad', 'jijik', 'jika', 'jikalau', 'jilbab', 'jilat', 'jilid',
  'jimak', 'jimat', 'jinak', 'jingga', 'jinjing', 'jinjit', 'jiplak', 'jitu', 'jiwa', 'jodoh',
  'joget', 'joging', 'joki', 'jolak', 'jomblo', 'jompo', 'jongkok', 'jongos', 'jorok', 'jotos',
  'jua', 'jual', 'juang', 'juara', 'jubah', 'jubel', 'jubir', 'judi', 'judul', 'juga',
  'jujur', 'julang', 'juli', 'juling', 'juluk', 'julur', 'jumat', 'jumbai', 'jumbo', 'jumlah',
  'jumpa', 'juni', 'junior', 'junjung', 'juntai', 'juragan', 'jurang', 'juri', 'jurnal', 'juru',
  'jurus', 'justru', 'juta',
  // K
  'kabar', 'kabel', 'kabin', 'kabinet', 'kabisat', 'kabupaten', 'kabul', 'kabur', 'kabut', 'kaca',
  'kacang', 'kacau', 'kacung', 'kadal', 'kadar', 'kader', 'kado', 'kafe', 'kaget', 'kagum',
  'kail', 'kain', 'kaisar', 'kait', 'kakak', 'kakap', 'kakatua', 'kakek', 'kaki', 'kaku',
  'kala', 'kalah', 'kalajengking', 'kalang', 'kalau', 'kalbu', 'kaldu', 'kalender', 'kaleng', 'kali',
  'kalimat', 'kalori', 'kalung', 'kalut', 'kamar', 'kambing', 'kambuh', 'kamera', 'kami', 'kamis',
  'kampa', 'kampanye', 'kampret', 'kampung', 'kampus', 'kamu', 'kamus', 'kanal', 'kanan', 'kancah',
  'kancil', 'kancing', 'kandang', 'kandas', 'kandidat', 'kandung', 'kangen', 'kanguru', 'kanibal', 'kanji',
  'kanker', 'kantin', 'kantong', 'kantor', 'kantuk', 'kanvas', 'kaos', 'kapak', 'kapal', 'kapan',
  'kapas', 'kapasitas', 'kaper', 'kapil', 'kapital', 'kapok', 'kapten', 'kapuk', 'kapur', 'karang',
  'karantina', 'karat', 'karate', 'karbon', 'karcis', 'kardus', 'karena', 'karet', 'kargo', 'karier',
  'karir', 'karisma', 'karma', 'karnaval', 'karpet', 'kartu', 'kartun', 'karung', 'karunia', 'karya',
  'kasa', 'kasar', 'kaset', 'kasih', 'kasir', 'kasta', 'kasur', 'kasus', 'kata', 'katak',
  'katalog', 'kategori', 'katering', 'katrol', 'katuk', 'katun', 'katup', 'kaul', 'kaum', 'kaus',
  'kawah', 'kawal', 'kawan', 'kawasan', 'kawat', 'kawin', 'kaya', 'kayak', 'kayuh', 'kayun',
  'kayu', 'kebab', 'kebal', 'kebin', 'kebun', 'keburu', 'kecam', 'kecambah', 'kecap', 'kece',
  'kecewa', 'kecil', 'kecoa', 'kecuali', 'kecut', 'kedai', 'kedelai', 'kedip', 'kedok', 'kedondong',
  'kedut', 'kejam', 'kejang', 'kejar', 'keji', 'keju', 'kejut', 'kekal', 'kekar', 'kekeh',
  'kelabu', 'keladi', 'kelahi', 'kelak', 'kelam', 'kelambu', 'kelana', 'kelapa', 'kelar', 'kelas',
  'keledai', 'kelelawar', 'kelereng', 'keliling', 'kelinci', 'keliru', 'kelok', 'kelola', 'kelompok', 'kelopak',
  'keluar', 'keluarga', 'keluh', 'kemah', 'kemarau', 'kemarin', 'kemas', 'kembali', 'kembang', 'kembar',
  'kembara', 'kembung', 'kemeja', 'kemiri', 'kempis', 'kemudi', 'kemudian', 'kena', 'kenal', 'kenan',
  'kenang', 'kenapa', 'kenari', 'kencan', 'kencang', 'kencur', 'kendala', 'kendali', 'kendang', 'kendara',
  'kendi', 'kendur', 'kening', 'kental', 'kentang', 'kentut', 'kenyal', 'kenyang', 'kenyata', 'keong',
  'kepak', 'kepal', 'kepala', 'kepang', 'keping', 'kepiting', 'kepok', 'kepompong', 'kepung', 'kera',
  'kerah', 'kerak', 'keram', 'keramas', 'keramat', 'keramik', 'keran', 'kerang', 'kerangka', 'keranjang',
  'kerap', 'keras', 'keraton', 'kerbau', 'kerdil', 'keren', 'kereta', 'kerikil', 'kering', 'keringat',
  'keripik', 'keris', 'keriting', 'kerja', 'kerling', 'kernet', 'kerok', 'kerongkongan', 'keropos', 'keroyok',
  'kertas', 'keruan', 'kerucut', 'kerudung', 'keruh', 'keruk', 'kerumun', 'kerupuk', 'kerut', 'kesal',
  'kesan', 'kesat', 'keset', 'kesohor', 'ketam', 'ketan', 'ketapang', 'ketat', 'ketawa', 'ketela',
  'ketiak', 'ketik', 'ketika', 'ketimun', 'ketok', 'ketua', 'ketuk', 'ketumbar', 'ketupat', 'khabar',
  'khalayak', 'khas', 'khawatir', 'khayal', 'khianat', 'khidmat', 'khilaf', 'khitan', 'khusus', 'kiamat',
  'kian', 'kiat', 'kibar', 'kiblat', 'kicau', 'kidal', 'kidung', 'kijang', 'kikil', 'kikir',
  'kikis', 'kikuk', 'kilang', 'kilap', 'kilas', 'kilat', 'kilau', 'kilo', 'kimia', 'kincir',
  'kini', 'kios', 'kipas', 'kiper', 'kira', 'kirab', 'kiri', 'kirim', 'kisah', 'kisar',
  'kisi', 'kismis', 'kisruh', 'kisut', 'kita', 'kitab', 'kitar', 'kiwi', 'klaim', 'klakson',
  'klasik', 'klaster', 'klenik', 'klien', 'klik', 'klimaks', 'klinik', 'klip', 'klise', 'kloning',
  'kloset', 'klub', 'knalpot', 'koalisi', 'koboi', 'kobar', 'kocak', 'kocok', 'kode', 'kodok',
  'koki', 'kokoh', 'kokpit', 'kolam', 'kolega', 'koleksi', 'kolektif', 'kolera', 'kolom', 'kolonel',
  'kolong', 'koloni', 'kolor', 'kolot', 'koma', 'komandan', 'komando', 'kombinasi', 'komedi', 'komentar',
  'komersial', 'komet', 'komik', 'komisi', 'komite', 'komitmen', 'komodo', 'kompak', 'kompas', 'kompetisi',
  'kompleks', 'komplit', 'komplot', 'komponen', 'kompor', 'kompos', 'komputer', 'komunal', 'komunikasi', 'komunitas',
  'konco', 'konde', 'kondisi', 'kondom', 'kondor', 'koneksi', 'konferensi', 'konflik', 'kongkalikong', 'kongkong',
  'kongres', 'konkret', 'konon', 'konsep', 'konser', 'konsisten', 'konsol', 'konspirasi', 'konstan', 'konstruksi',
  'konsul', 'konsumen', 'kontak', 'kontan', 'konteks', 'konten', 'kontes', 'kontrak', 'kontras', 'kontrol',
  'konvoi', 'konyol', 'koordinasi', 'kopek', 'koper', 'koperasi', 'kopi', 'kopling', 'kopral', 'koprol',
  'koran', 'korban', 'korek', 'koreksi', 'korelasi', 'koreografi', 'koridor', 'kornea', 'kornet', 'korosi',
  'korps', 'korslet', 'korting', 'korupsi', 'kosa', 'kosakata', 'kosmetik', 'kosmik', 'kosong', 'kostum',
  'kota', 'kotak', 'kotor', 'koyak', 'kram', 'kran', 'kreatif', 'kreasi', 'kredit', 'kresek',
  'kriket', 'kriminal', 'krisis', 'kristal', 'kriteria', 'kritik', 'kritis', 'kronis', 'kronologi', 'kroto',
  'kuah', 'kuak', 'kuala', 'kuali', 'kualitas', 'kuantitas', 'kuap', 'kuarsa', 'kuartal', 'kuas',
  'kuasa', 'kuat', 'kuatir', 'kubah', 'kubang', 'kubik', 'kubis', 'kubu', 'kubur', 'kubus',
  'kucai', 'kucel', 'kucing', 'kucur', 'kuda', 'kudeta', 'kudis', 'kudung', 'kudus', 'kuil',
  'kuis', 'kuiz', 'kujang', 'kuku', 'kukuh', 'kukus', 'kulak', 'kuli', 'kuliah', 'kuliner',
  'kulit', 'kulkas', 'kulon', 'kultum', 'kultur', 'kulup', 'kuman', 'kumandang', 'kumat', 'kumbang',
  'kumis', 'kumpul', 'kumuh', 'kumur', 'kumus', 'kunang', 'kunci', 'kuncir', 'kuncup', 'kuning',
  'kunjung', 'kuno', 'kunta', 'kuntul', 'kuntum', 'kunyah', 'kunyit', 'kuota', 'kupas', 'kupat',
  'kuping', 'kupon', 'kupu', 'kura', 'kurang', 'kurap', 'kuras', 'kurator', 'kurawal', 'kurban',
  'kurir', 'kurma', 'kursi', 'kursus', 'kurun', 'kurung', 'kurus', 'kurva', 'kusal', 'kusam',
  'kusen', 'kusir', 'kusta', 'kusuma', 'kusut', 'kutang', 'kutat', 'kutik', 'kutil', 'kutip',
  'kutu', 'kutub', 'kutuk', 'kuyup',
  // L
  'laba', 'label', 'labil', 'labrak', 'labu', 'labuh', 'lacak', 'laci', 'lada', 'ladang',
  'laden', 'lading', 'lafal', 'laga', 'lagak', 'lagi', 'lagu', 'lahan', 'lahap', 'lahar',
  'lahir', 'lain', 'lajang', 'laju', 'lajur', 'lakban', 'laki', 'laknat', 'lakon', 'laksa',
  'laksana', 'laku', 'lalai', 'lalap', 'lalat', 'lalim', 'lalu', 'lama', 'laman', 'lamar',
  'lambai', 'lamban', 'lambang', 'lambat', 'lambung', 'lampau', 'lampias', 'lampir', 'lampu', 'lampung',
  'lamun', 'lancang', 'lancar', 'lancip', 'landai', 'landak', 'landas', 'langga', 'langgan', 'langgar',
  'langgeng', 'langit', 'langkah', 'langka', 'langkan', 'langsing', 'langsir', 'langsung', 'langu', 'lanjut',
  'lansia', 'lantai', 'lantak', 'lantang', 'lantar', 'lantas', 'lentera', 'lantik', 'lantun', 'lantur',
  'lapak', 'lapang', 'lapar', 'lapis', 'lapor', 'laptop', 'lapuk', 'lara', 'larang', 'laras',
  'lari', 'larik', 'laris', 'laron', 'larut', 'larva', 'lasak', 'laser', 'laskar', 'lata',
  'latah', 'latar', 'laten', 'latih', 'lauk', 'laung', 'laut', 'lava', 'lawak', 'lawan',
  'lawas', 'lawat', 'layak', 'layan', 'layang', 'layar', 'layat', 'layu', 'layur', 'lazim',
  'lebah', 'lebai', 'lebak', 'lebam', 'leban', 'lebar', 'lebaran', 'lebat', 'lebih', 'lebur',
  'lecet', 'lecut', 'ledak', 'ledek', 'lelah', 'lelang', 'lelap', 'lele', 'leleh', 'leluasa',
  'lelucon', 'lemah', 'lemak', 'lemang', 'lemari', 'lemau', 'lembab', 'lembaga', 'lembah', 'lembam',
  'lembar', 'lembek', 'lembing', 'lembu', 'lembur', 'lembut', 'lempar', 'lempeng', 'lempung', 'lena',
  'lencana', 'lenceng', 'lendir', 'lengan', 'lengang', 'lengkap', 'lengkeng', 'lengket', 'lengking', 'lengkuas',
  'lengkung', 'lengos', 'lengser', 'lenong', 'lensa', 'lentik', 'lentur', 'lenyap', 'lepas', 'lepat',
  'lepeh', 'lepek', 'lerai', 'lereng', 'lesap', 'lesbi', 'lesehan', 'leset', 'lesi', 'lesir',
  'lestari', 'lesu', 'lesung', 'leta', 'letak', 'letih', 'leting', 'letnan', 'letoy', 'letup',
  'letus', 'level', 'lever', 'lewat', 'lezat', 'liang', 'liar', 'liat', 'libas', 'libat',
  'liberal', 'libur', 'licik', 'licin', 'lidah', 'lidi', 'liga', 'lihat', 'liku', 'likuid',
  'lila', 'lilin', 'lilit', 'lima', 'limau', 'limbah', 'limbung', 'limpa', 'limpah', 'limpung',
  'linang', 'lincah', 'lindas', 'lindu', 'lindung', 'linear', 'lingga', 'linggis', 'lingkar', 'lingkup',
  'linglung', 'lingsir', 'lini', 'lintah', 'lintang', 'lintas', 'linting', 'linu', 'lipan', 'lipas',
  'lipat', 'lipstik', 'lipur', 'liput', 'lirik', 'liris', 'lisan', 'lisensi', 'listrik', 'lisut',
  'liter', 'literasi', 'liuk', 'liur', 'liwat', 'liwet', 'loba', 'lobak', 'lobi', 'lobster',
  'locot', 'lodeh', 'logam', 'logat', 'logika', 'logis', 'logistik', 'logo', 'lohok', 'loji',
  'loka', 'lokakarya', 'lokal', 'lokasi', 'loket', 'lokomotif', 'loloh', 'lolong', 'lolos', 'lomba',
  'lombok', 'lombong', 'lompat', 'lompong', 'loncat', 'lonceng', 'loncer', 'loncos', 'londong', 'longgar',
  'longok', 'longsor', 'lonjak', 'lonjong', 'lontar', 'lonte', 'lontong', 'loreng', 'lorong', 'losin',
  'losmen', 'loteng', 'lotere', 'lotus', 'lowong', 'loyal', 'loyang', 'loyo', 'luah', 'luak',
  'luang', 'luap', 'luar', 'luas', 'lubang', 'lubuk', 'lucu', 'lucut', 'ludah', 'ludas',
  'ludes', 'lugu', 'luhur', 'luka', 'lukis', 'luku', 'luluh', 'luluk', 'lulur', 'lulus',
  'lulut', 'lumang', 'lumas', 'lumat', 'lumayan', 'lumba', 'lumbung', 'lumer', 'lumpia', 'lumpuh',
  'lumpur', 'lumrah', 'lumur', 'lumut', 'lunak', 'lunas', 'luncur', 'lundu', 'lunglai', 'lungsin',
  'lunjur', 'lunta', 'luntur', 'lupa', 'lupat', 'luput', 'lurah', 'lurik', 'luru', 'luruh',
  'lurus', 'lurut', 'lusa', 'lusin', 'lusuh', 'lutung', 'lutut', 'luwes', 'luyu', 'luyut',
  // M
  'maaf', 'mabang', 'mabes', 'mabuk', 'macam', 'macan', 'macet', 'mada', 'madam', 'madat',
  'madrasah', 'madu', 'madya', 'mafia', 'magang', 'magelang', 'magis', 'magma', 'magnet', 'maha',
  'mahal', 'mahar', 'maharaja', 'mahasiswa', 'mahir', 'mahkota', 'mahoni', 'main', 'mair', 'majal',
  'majalah', 'majas', 'majelis', 'majemuk', 'majikan', 'maju', 'majun', 'maka', 'makalah', 'makam',
  'makan', 'makar', 'makaroni', 'makelar', 'makhluk', 'maki', 'makin', 'maklum', 'maklumat', 'makmur',
  'makna', 'makro', 'maksiat', 'maksimal', 'maksud', 'maktab', 'mala', 'malah', 'malaikat', 'malam',
  'malang', 'malap', 'malaria', 'malas', 'malau', 'maligai', 'malik', 'maling', 'malu', 'mama',
  'mamah', 'mamak', 'mamalia', 'maman', 'mamar', 'mambo', 'mami', 'mampir', 'mampu', 'mampus',
  'mana', 'manajemen', 'manajer', 'manakala', 'manasik', 'mancung', 'manda', 'mandala', 'mandat', 'mandek',
  'mandi', 'mandiri', 'mandor', 'mandul', 'manfaat', 'mangap', 'mangga', 'manggis', 'manggut', 'mangkal',
  'mangkat', 'mangkel', 'mangkir', 'mangkok', 'mangkuk', 'mangsa', 'mangu', 'mania', 'manik', 'manis',
  'manja', 'manjur', 'manset', 'mantan', 'mantap', 'mantel', 'mantra', 'mantri', 'mantu', 'mantul',
  'manual', 'manula', 'manusia', 'manuskrip', 'mapan', 'mara', 'marah', 'marak', 'maraton', 'maret',
  'marga', 'margarin', 'margin', 'marhaban', 'mari', 'marina', 'marinir', 'maritim', 'marka', 'markas',
  'market', 'markisa', 'marmer', 'marot', 'martabak', 'martabat', 'martil', 'marut', 'masa', 'masak',
  'masalah', 'masam', 'masjid', 'maskapai', 'masker', 'maskot', 'maslahat', 'masokis', 'massa', 'massal',
  'master', 'masuk', 'masyarakat', 'masyhur', 'mata', 'matahari', 'matang', 'matematika', 'materi', 'material',
  'mati', 'matra', 'matras', 'matriks', 'matur', 'maulid', 'maung', 'maut', 'mawar', 'mawas',
  'maya', 'mayang', 'mayat', 'mayit', 'mayones', 'mayor', 'mayung', 'mazhab', 'mebel', 'medali',
  'medan', 'media', 'median', 'mediasi', 'medis', 'meditasi', 'medium', 'mega', 'megah', 'megap',
  'meja', 'mejan', 'mekanisme', 'mekar', 'melar', 'melati', 'melayu', 'melek', 'melempem', 'meler',
  'melesat', 'meleset', 'melipir', 'melodi', 'melong', 'melon', 'melulu', 'melur', 'memang', 'memar',
  'mempan', 'mempelai', 'memori', 'menang', 'menantu', 'menara', 'mencit', 'mencret', 'mendak', 'mendem',
  'mending', 'mendung', 'mengap', 'mengapa', 'mengerti', 'mengi', 'mengkal', 'menir', 'menit', 'menjangan',
  'menjelang', 'menjura', 'menoreh', 'mentah', 'mental', 'mentang', 'mentari', 'mentega', 'menteng', 'menteri',
  'mentimun', 'mentok', 'mentol', 'mentor', 'menu', 'menung', 'menur', 'meong', 'mepet', 'merah',
  'merak', 'merana', 'merang', 'meranti', 'merayu', 'mercon', 'merdeka', 'merdu', 'mereka', 'merek',
  'merem', 'meriang', 'merica', 'meriah', 'merinding', 'meringis', 'merjan', 'merpati', 'mertua', 'merujuk',
  'mesan', 'mesem', 'mesin', 'mesiu', 'meski', 'mesra', 'mesti', 'mesum', 'meta', 'metafora',
  'metal', 'meteor', 'meter', 'meterai', 'metode', 'metro', 'mewah', 'mewek', 'miang', 'migas',
  'migran', 'migrasi', 'migrain', 'mihrab', 'mika', 'mikro', 'mikroba', 'mikrofon', 'milad', 'miliar',
  'milik', 'milisi', 'militer', 'mimbar', 'mimik', 'mimisan', 'mimpi', 'minat', 'minder', 'mineral',
  'minggat', 'minggu', 'mini', 'miniatur', 'minimal', 'minimum', 'minor', 'minta', 'mintakat', 'minum',
  'minus', 'minyak', 'mirah', 'mirip', 'miring', 'miris', 'misai', 'misal', 'misi', 'miskram',
  'miskin', 'misoa', 'mistar', 'misteri', 'mistik', 'mistis', 'mitos', 'mitra', 'mobil', 'mocca',
  'modal', 'mode', 'model', 'modem', 'moderat', 'modern', 'modifikasi', 'modin', 'modis', 'modul',
  'modus', 'moga', 'mogok', 'mohon', 'mojang', 'moka', 'molek', 'molekul', 'molor', 'momen',
  'momentum', 'monarki', 'moncong', 'mondar', 'mondok', 'moneter', 'mongol', 'monitor', 'monolog', 'monopoli',
  'monorel', 'monoton', 'monster', 'montir', 'montok', 'monumen', 'monyet', 'mopit', 'moral', 'morat',
  'moreng', 'morfem', 'morfin', 'mori', 'morong', 'mortar', 'mosaik', 'mosi', 'motel', 'motif',
  'motivasi', 'motor', 'moto', 'moyang', 'mozaik', 'muai', 'muak', 'mual', 'mualaf', 'mualim',
  'muara', 'muat', 'muazin', 'mubarak', 'mubazir', 'muda', 'mudah', 'mudarat', 'mudik', 'mufakat',
  'mufti', 'mug', 'muhibah', 'mujarab', 'mujair', 'mujur', 'muka', 'mukadimah', 'mukena', 'mukim',
  'mukjizat', 'mukmin', 'mula', 'mulas', 'mulai', 'mulia', 'muluk', 'mulur', 'mulus', 'mulut',
  'mumet', 'mumi', 'mumpung', 'mumpuni', 'munafik', 'munajat', 'muncrat', 'muncul', 'muncung', 'mundur',
  'mungil', 'mungkar', 'mungkin', 'mungkir', 'mungsing', 'munjung', 'muntah', 'muntir', 'murad', 'murah',
  'murai', 'mural', 'muram', 'murang', 'murba', 'murca', 'muri', 'murid', 'muris', 'murka',
  'murni', 'murtad', 'murung', 'murup', 'musafir', 'musang', 'museum', 'mushola', 'musibah', 'musik',
  'musim', 'muskil', 'muslim', 'musnah', 'mustahil', 'mustajab', 'mustika', 'musuh', 'musyawarah', 'mutakhir',
  'mutasi', 'mutiara', 'mutlak', 'mutu', 'muzakir', 'muzaki',
  // N
  'nabati', 'nabi', 'nada', 'nadi', 'nadir', 'nafas', 'nafkah', 'nafsu', 'naga', 'nahas',
  'nahkoda', 'naif', 'naik', 'najis', 'nakal', 'nakhoda', 'nalar', 'nali', 'naluri', 'nama',
  'nampak', 'namun', 'nanah', 'nanar', 'nanas', 'nanda', 'nangka', 'nanti', 'napal', 'napas',
  'napi', 'napsu', 'nara', 'narapidana', 'narasi', 'narator', 'narkoba', 'narpati', 'narsis', 'nasab',
  'nasabah', 'nasib', 'nasi', 'nasihat', 'nasional', 'naskah', 'nasrani', 'nastar', 'natal', 'natar',
  'natrium', 'natural', 'naung', 'navigasi', 'nayaga', 'nazar', 'negara', 'negatif', 'negeri', 'negosiasi',
  'nekat', 'nekad', 'nektar', 'nelayan', 'nenek', 'nenes', 'neo', 'neon', 'nepotisme', 'neraca',
  'neraka', 'neto', 'netra', 'netral', 'netto', 'nganga', 'ngantuk', 'ngawur', 'ngengat', 'ngeri',
  'ngiang', 'ngilu', 'ngobrol', 'ngotot', 'niaga', 'niat', 'nibung', 'nidra', 'nifas', 'nihil',
  'nikah', 'nikel', 'nikmat', 'nikotin', 'nila', 'nilai', 'nilam', 'nilon', 'nina', 'ninabobo',
  'ningrat', 'nipah', 'nipis', 'nira', 'nirmala', 'nirwana', 'nisan', 'nisbah', 'nisbi', 'niscaya',
  'niskala', 'nista', 'nitrat', 'nitrogen', 'niyaga', 'noda', 'nodus', 'noktah', 'nol', 'nomaden',
  'nominal', 'nominasi', 'nomor', 'nona', 'nonaktif', 'nongkrong', 'noni', 'nonstop', 'nonton', 'norma',
  'normal', 'nostalgia', 'nota', 'notaris', 'notasi', 'notes', 'notula', 'notulen', 'novel', 'november',
  'nuansa', 'nubuat', 'nugget', 'nujum', 'nukil', 'nuklir', 'nul', 'numpang', 'nun', 'nuraga',
  'nurani', 'nuri', 'nusa', 'nusantara', 'nutrisi', 'nyala', 'nyali', 'nyaman', 'nyamuk', 'nyanyi',
  'nyaring', 'nyaris', 'nyata', 'nyawa', 'nyenyak', 'nyeri', 'nyiur', 'nyonya',
  // O
  'oasis', 'obat', 'obeng', 'obesitas', 'obituari', 'objek', 'objektif', 'oblak', 'obligasi', 'obor',
  'obrak', 'obral', 'obrol', 'observasi', 'obsesi', 'oceh', 'odol', 'odong', 'ofensif', 'ofset',
  'ogah', 'ogel', 'ohm', 'ojek', 'ojol', 'oknum', 'oktaf', 'oktan', 'oktava', 'oktober',
  'okulasi', 'olah', 'olahraga', 'oleng', 'oles', 'oli', 'olimpiade', 'olok', 'ombak', 'omel',
  'omong', 'ompol', 'ompong', 'omset', 'omzet', 'onani', 'onar', 'oncom', 'onde', 'ondel',
  'onderdil', 'onggok', 'ongkang', 'ongkos', 'online', 'ons', 'onta', 'onyak', 'opak', 'opal',
  'opel', 'open', 'opera', 'operasi', 'operator', 'operet', 'opini', 'opium', 'oplah', 'oplos',
  'opor', 'oposisi', 'opsional', 'optik', 'optimal', 'optimis', 'opus', 'orak', 'oral', 'orang',
  'oranye', 'orasi', 'orator', 'orbit', 'orde', 'order', 'ordinal', 'ordinat', 'ordner', 'oregano',
  'organ', 'organik', 'organisasi', 'organis', 'orgasme', 'oriental', 'orientasi', 'origami', 'orisinil', 'orkes',
  'orkestra', 'ornamen', 'orok', 'oromat', 'ortodoks', 'osean', 'oseng', 'otak', 'otomatis', 'otonomi',
  'otopsi', 'otoritas', 'otoriter', 'otot', 'oval', 'ovarium', 'oven', 'over', 'ovulasi', 'ovum',
  'oyak', 'oyong', 'ozon',
  // P
  'pabrik', 'pacar', 'paceklik', 'pacu', 'pacul', 'pada', 'padahal', 'padam', 'padan', 'padang',
  'padat', 'paderi', 'padi', 'padma', 'padu', 'paduka', 'paduan', 'pagan', 'pagar', 'pagelaran',
  'pagi', 'pagoda', 'pagu', 'pagut', 'paha', 'pahala', 'paham', 'pahat', 'pahit', 'pahlawan',
  'pailit', 'pajang', 'pajak', 'pakai', 'pakal', 'pakan', 'pakar', 'pakat', 'pakde', 'paket',
  'pakis', 'pakta', 'paksa', 'paku', 'pal', 'pala', 'palang', 'palapa', 'palas', 'palat',
  'palau', 'palem', 'palet', 'paling', 'palis', 'palka', 'palma', 'palsu', 'paltu', 'palu',
  'palung', 'palut', 'pamah', 'paman', 'pamer', 'pamflet', 'pamit', 'pamong', 'pamor', 'pampat',
  'pamrih', 'pana', 'panah', 'panas', 'panau', 'panca', 'pancang', 'pancar', 'panci', 'pancing',
  'pancung', 'pancur', 'panda', 'pandai', 'pandak', 'pandan', 'pandang', 'pandemi', 'pandir', 'pandu',
  'panel', 'panen', 'pangestu', 'panggah', 'panggang', 'panggil', 'panggul', 'panggung', 'pangkah', 'pangkal',
  'pangkas', 'pangkat', 'pangku', 'panglima', 'panglong', 'pangsa', 'pangsi', 'pangur', 'panik', 'panil',
  'panitera', 'panitia', 'panja', 'panjang', 'panjar', 'panjat', 'panji', 'panjul', 'pantai', 'pantak',
  'pantang', 'pantas', 'pantat', 'pantau', 'panti', 'pantik', 'pantul', 'pantun', 'panu', 'panutan',
  'papa', 'papah', 'papak', 'papan', 'papar', 'papas', 'papaya', 'paprika', 'papua', 'para',
  'parabola', 'parade', 'paradigma', 'paradoks', 'paraf', 'parafin', 'paragraf', 'parah', 'parak', 'paralel',
  'parameter', 'paramita', 'paranoid', 'parang', 'parap', 'paras', 'parasit', 'parasut', 'parau', 'pardi',
  'pare', 'parenkim', 'pari', 'paria', 'paripurna', 'parit', 'pariwisata', 'parka', 'parket', 'parkir',
  'parlemen', 'parodi', 'parokial', 'paron', 'parsel', 'partai', 'partikel', 'partisi', 'partisipasi', 'partner',
  'paru', 'paruh', 'parut', 'pas', 'pasah', 'pasai', 'pasak', 'pasal', 'pasang', 'pasar',
  'pasca', 'paseban', 'paser', 'pasien', 'pasif', 'pasifik', 'pasir', 'pasrah', 'pasta', 'pastel',
  'pasti', 'pastor', 'pastoral', 'pasukan', 'pasung', 'patah', 'pataka', 'paten', 'pateri', 'patetis',
  'pati', 'patih', 'patik', 'patil', 'patin', 'patina', 'patio', 'patok', 'patola', 'patologi',
  'patriot', 'patroli', 'patron', 'patuh', 'patuk', 'patung', 'patut', 'pauh', 'pauk', 'paung',
  'paus', 'paut', 'pawai', 'pawang', 'paya', 'payah', 'payau', 'payet', 'payu', 'payung',
  'pecah', 'pecai', 'pecak', 'pecal', 'pecat', 'pecel', 'peci', 'pecok', 'pecun', 'pecut',
  'peda', 'pedada', 'pedagogi', 'pedal', 'pedang', 'pedas', 'pedati', 'pedel', 'pedesaan', 'pedet',
  'pedih', 'pedis', 'pedoman', 'peduli', 'pegal', 'pegang', 'pegar', 'pegas', 'pegat', 'pegawai',
  'pegel', 'pegon', 'pejal', 'pejam', 'peka', 'pekak', 'pekan', 'pekat', 'pekerti', 'pekik',
  'peking', 'pekir', 'peksi', 'pekuk', 'pel', 'pelaga', 'pelah', 'pelak', 'pelamin', 'pelan',
  'pelana', 'pelang', 'pelangi', 'pelanting', 'pelas', 'pelat', 'pelatuk', 'pelawa', 'pelayan', 'pelebaya',
  'pelecet', 'pelek', 'pelekat', 'pelekok', 'pelepah', 'peleset', 'pelesir', 'pelesit', 'pelet', 'pelihara',
  'pelik', 'pelikan', 'pelintir', 'pelipis', 'pelipit', 'pelir', 'pelita', 'pelitur', 'pelni', 'peloh',
  'pelojok', 'pelonco', 'pelong', 'pelopor', 'pelor', 'pelosok', 'pelotot', 'peluang', 'peluh', 'peluk',
  'pelukis', 'pelupuk', 'peluru', 'pelurut', 'pemali', 'pematang', 'pemeo', 'pempek', 'pemuda', 'pemudi',
  'pena', 'penak', 'penalti', 'penang', 'penasaran', 'penat', 'penataran', 'penatu', 'pencak', 'pencar',
  'pencet', 'pencil', 'pencoleng', 'pencot', 'penda', 'pendam', 'pendapa', 'pendek', 'pendekar', 'pendeta',
  'pending', 'pendopo', 'penduk', 'penek', 'penetrasi', 'pengap', 'pengaruh', 'pengat', 'pengawal', 'pengeng',
  'pengeran', 'penggal', 'penggar', 'penggawa', 'pengin', 'pengkar', 'pengki', 'pengkol', 'pengkor', 'pengulu',
  'peni', 'penis', 'peniti', 'penjara', 'penjuru', 'penonton', 'pensil', 'pensiun', 'penta', 'pental',
  'pentang', 'pentas', 'pentil', 'penting', 'pentol', 'pentung', 'penuh', 'penyu', 'peot', 'pepah',
  'pepak', 'pepat', 'pepaya', 'pepek', 'peper', 'pepes', 'pepet', 'per', 'pera', 'perabot',
  'perada', 'perah', 'perahu', 'perai', 'perak', 'peraka', 'peram', 'peran', 'perang', 'perangai',
  'perangko', 'peranjat', 'peranti', 'perap', 'peras', 'perat', 'perata', 'perawan', 'perawi', 'perbal',
  'perban', 'perbani', 'percaya', 'percik', 'percil', 'percis', 'percuma', 'perdana', 'perdata', 'perdi',
  'perdu', 'pere', 'peredus', 'perek', 'perempuan', 'peres', 'performa', 'perfusi', 'pergi', 'pergok',
  'pergola', 'peri', 'peribahasa', 'peridi', 'perigi', 'perih', 'perihal', 'perikemanusiaan', 'periksa', 'perilaku',
  'perimbon', 'perinci', 'perindu', 'pering', 'peringkat', 'perintah', 'periode', 'periodik', 'perisai', 'periskop',
  'peristiwa', 'periuk', 'perjaka', 'perkara', 'perkasa', 'perkedel', 'perkosa', 'perkutut', 'perlahan', 'perlak',
  'perlente', 'perli', 'perlip', 'perlu', 'perlus', 'permadani', 'permai', 'permaisuri', 'permanen', 'permata',
  'permen', 'permisi', 'pernah', 'pernak', 'pernis', 'peroi', 'peron', 'peronyok', 'perosok', 'perosot',
  'perot', 'pers', 'persada', 'persegi', 'persen', 'persepsi', 'persero', 'persil', 'persis', 'persona',
  'personal', 'personel', 'perspektif', 'persuasi', 'pertama', 'pertanda', 'pertiwi', 'peruk', 'perum', 'perun',
  'perunggu', 'perus', 'perusa', 'perut', 'perwira', 'pes', 'pesai', 'pesak', 'pesam', 'pesan',
  'pesanggrahan', 'pesangon', 'pesantren', 'pesat', 'pesawat', 'pesek', 'peser', 'pesero', 'peserta', 'peset',
  'pesiar', 'pesimis', 'pesinden', 'pesing', 'pesisir', 'peso', 'pesok', 'pesona', 'pesong', 'pesta',
  'pestisida', 'pestol', 'pesuk', 'pesut', 'peta', 'petah', 'petai', 'petak', 'petaka', 'petal',
  'petala', 'petam', 'petan', 'petang', 'petani', 'petas', 'petek', 'petel', 'peten', 'peteng',
  'peti', 'petik', 'petilan', 'petinggi', 'petir', 'petis', 'petisi', 'petita', 'petok', 'petola',
  'petor', 'petromaks', 'petua', 'petuah', 'petugas', 'petunjuk', 'petus', 'petut', 'pewat', 'peyek',
  'peyeum', 'peyot', 'piala', 'pialang', 'piama', 'piang', 'piano', 'piara', 'pias', 'piatu',
  'piawai', 'pica', 'picah', 'picik', 'picis', 'picu', 'pidana', 'pidato', 'pidekso', 'pidi',
  'pigmen', 'pigura', 'pihak', 'pijah', 'pijak', 'pijar', 'pijat', 'pijit', 'pikap', 'pikat',
  'pikau', 'pike', 'piket', 'pikir', 'piknik', 'pikul', 'pikun', 'pikup', 'pil', 'pilah',
  'pilak', 'pilar', 'pilas', 'pilau', 'pilek', 'pilih', 'pilin', 'pilis', 'pilon', 'pilot',
  'pilu', 'pilus', 'pimpin', 'pin', 'pinak', 'pinang', 'pinar', 'pincang', 'pincuk', 'pincut',
  'pinda', 'pindah', 'pindai', 'pindang', 'pinding', 'ping', 'pinga', 'pingai', 'pinggan', 'pinggang',
  'pinggir', 'pinggul', 'pingit', 'pingkal', 'pingkau', 'pingkel', 'pingpong', 'pingsan', 'pingul', 'pinis',
  'pinjal', 'pinjam', 'pinjung', 'pinset', 'pinta', 'pintal', 'pintar', 'pintas', 'pintil', 'pintu',
  'pintur', 'pinus', 'pion', 'pionir', 'pipa', 'pipet', 'pipi', 'pipih', 'pipil', 'pipis',
  'pipit', 'pir', 'pirai', 'piramida', 'pirang', 'piranti', 'pirasat', 'pirau', 'pirik', 'piring',
  'pirsa', 'pirus', 'pisah', 'pisang', 'pisau', 'pisik', 'pisin', 'pisit', 'piskal', 'pispot',
  'pistil', 'pistol', 'piston', 'pisuh', 'pita', 'pitah', 'pitak', 'pitam', 'pitang', 'pitar',
  'pitawat', 'piter', 'piting', 'piton', 'pitrah', 'pitu', 'pituitari', 'piut', 'piutang', 'piyama',
  'piyik', 'piza', 'pizza', 'plafon', 'plagiat', 'plakat', 'plaket', 'plaksegel', 'plan', 'planaria',
  'planet', 'plang', 'planit', 'plankton', 'planologi', 'plasma', 'plaster', 'plastik', 'plat', 'platina',
  'platinum', 'platuk', 'plaza', 'pleidoi', 'pleno', 'pleonasme', 'plesir', 'plester', 'plintir', 'plonga',
  'plonco', 'plong', 'plontos', 'plot', 'plum', 'plumbum', 'plumpung', 'plural', 'plus', 'pluto',
  'podium', 'pohon', 'poin', 'poise', 'pojok', 'pokal', 'poker', 'poket', 'poko', 'pokok',
  'pokrol', 'poksai', 'pokta', 'pol', 'pola', 'polah', 'polan', 'polang', 'polar', 'polaritas',
  'poldan', 'polder', 'polemik', 'poleng', 'polenter', 'poles', 'polet', 'poli', 'poligami', 'poligon',
  'poliklinik', 'polimer', 'polio', 'polip', 'polis', 'polisi', 'politik', 'polka', 'polmah', 'polo',
  'polok', 'polong', 'polos', 'polowijo', 'polusi', 'pompa', 'pompang', 'pompong', 'pon', 'ponakan',
  'ponco', 'pondar', 'pondasi', 'pondik', 'pondoh', 'pondok', 'pondong', 'pongah', 'ponggang', 'ponggok',
  'pongkol', 'pongsu', 'poni', 'ponil', 'ponok', 'ponor', 'ponsel', 'pontang', 'ponten', 'pontoh',
  'ponton', 'ponyok', 'pop', 'popi', 'poplin', 'popok', 'popor', 'populer', 'pora', 'porah',
  'porak', 'pori', 'porno', 'porok', 'porong', 'poros', 'porot', 'porsi', 'portal', 'portir',
  'porto', 'pos', 'pose', 'posisi', 'positif', 'poskar', 'poso', 'poster', 'postulat', 'postur',
  'poswesel', 'pot', 'potas', 'potasium', 'potel', 'potensi', 'potia', 'potlot', 'potol', 'potong',
  'potret', 'poyang', 'pra', 'praba', 'prabu', 'prada', 'praduga', 'pragmatis', 'prah', 'prahara',
  'praja', 'prajurit', 'prakarsa', 'prakata', 'prakira', 'praktik', 'praktis', 'pramugara', 'pramugari', 'pramuka',
  'pramuria', 'pramusaji', 'pramuwisma', 'prana', 'pranata', 'prangko', 'prapanca', 'prapesta', 'prapustaka', 'prarekonstruksi',
  'prasarana', 'prasangka', 'prasasti', 'prasejarah', 'prasmanan', 'pratama', 'prawira', 'prayojana', 'predator', 'predikat',
  'prediksi', 'preferensi', 'prei', 'preman', 'prematur', 'premi', 'premier', 'premis', 'premium', 'prenjak',
  'preposisi', 'prerogatif', 'pres', 'presbiopi', 'preseden', 'presensi', 'presentasi', 'presiden', 'presidium', 'presisi',
  'prestasi', 'prestise', 'presto', 'pretel', 'prevalensi', 'preventif', 'pria', 'priayi', 'pribadi', 'pribumi',
  'prigel', 'prihatin', 'prima', 'primadona', 'primata', 'primbon', 'primer', 'primitif', 'primordial', 'prinsip',
  'prioritas', 'prisma', 'privat', 'privasi', 'priyayi', 'pro', 'probabilitas', 'problem', 'prodeo', 'produk',
  'produksi', 'produsen', 'profan', 'profesi', 'profesor', 'profil', 'profit', 'program', 'progres', 'progresif',
  'proklamasi', 'prolog', 'promenade', 'prominen', 'promiskuitas', 'promo', 'promosi', 'promotor', 'promovendus', 'pronomina',
  'propaganda', 'propana', 'propelan', 'propeler', 'propinsi', 'proporsi', 'proposal', 'propulsi', 'prosa', 'prosedur',
  'proses', 'prosesi', 'prosesor', 'prospek', 'prospektus', 'prostat', 'prostitusi', 'protagonis', 'proteksi', 'protein',
  'protes', 'protestan', 'protokol', 'proton', 'protoplasma', 'prototipe', 'provinsi', 'provisi', 'provokasi', 'provokator',
  'proyek', 'proyeksi', 'proyektil', 'proyektor', 'pruritus', 'psikiater', 'psikiatri', 'psikis', 'psikolog', 'psikologi',
  'psikopat', 'psikosis', 'psikotes', 'psikotropika', 'puadai', 'puah', 'puak', 'puaka', 'pual', 'pualam',
  'puan', 'puas', 'puasa', 'puatang', 'pub', 'puber', 'pubertas', 'publik', 'publikasi', 'publisitas',
  'pucang', 'pucat', 'pucik', 'pucuk', 'pucung', 'pudar', 'pudat', 'pudel', 'pudi', 'puding',
  'pudur', 'pugak', 'pugar', 'pugas', 'puguh', 'puing', 'puisi', 'puja', 'pujangga', 'puji',
  'pujuk', 'pujur', 'pujut', 'pukah', 'pukal', 'pukang', 'pukas', 'pukat', 'pukau', 'puki',
  'pukul', 'pul', 'pula', 'pulai', 'pulan', 'pulang', 'pulas', 'pulasari', 'pulau', 'pulen',
  'pules', 'puli', 'pulih', 'pulik', 'pulir', 'pulp', 'pulpa', 'pulpen', 'pulsa', 'pulsar',
  'puluh', 'pulun', 'pulung', 'pulut', 'puma', 'pun', 'punah', 'punai', 'punakawan', 'punar',
  'punat', 'punca', 'puncak', 'punci', 'pundak', 'punden', 'pundi', 'punding', 'punduh', 'punduk',
  'pundung', 'pung', 'pungak', 'punggah', 'punggai', 'punggal', 'punggawa', 'pungguk', 'punggung', 'punggur',
  'pungkah', 'pungkas', 'pungkur', 'pungli', 'pungsi', 'pungtuasi', 'punguk', 'pungut', 'punia', 'punk',
  'puntal', 'puntang', 'punti', 'puntianak', 'puntir', 'puntuk', 'puntul', 'puntung', 'punuk', 'punya',
  'pupil', 'pupu', 'pupuh', 'pupuk', 'pupur', 'pupus', 'puput', 'pura', 'purba', 'purbakala',
  'purbani', 'purbasangka', 'purbawisesa', 'puri', 'purik', 'puris', 'puritan', 'purna', 'purnama', 'purnawirawan',
  'purser', 'puru', 'puruk', 'purun', 'purus', 'purut', 'purwa', 'purwakanti', 'pusa', 'pusaka',
  'pusang', 'pusar', 'pusara', 'pusat', 'puser', 'pusing', 'puspa', 'puspita', 'pusta', 'pustaka',
  'pusu', 'pusung', 'pusut', 'put', 'putar', 'putat', 'puter', 'putera', 'puteri', 'puti',
  'putih', 'putik', 'puting', 'putra', 'putri', 'putu', 'putus', 'putut', 'puyer', 'puyonghai',
  'puyu', 'puyuh', 'puyung',
  // Q
  'qada', 'qari', 'qariah', 'qasar', 'qiam', 'qiblat', 'qiraah', 'qiraat', 'qiyas', 'qunut',
  'quran',
  // R
  'raba', 'raban', 'rabana', 'rabani', 'rabas', 'rabat', 'rabi', 'rabies', 'rabik', 'rabit',
  'rabu', 'rabuk', 'rabun', 'rabung', 'rabut', 'racak', 'racau', 'racik', 'racuh', 'racun',
  'rada', 'radah', 'radai', 'radak', 'radang', 'radar', 'radas', 'raden', 'rades', 'radian',
  'radiasi', 'radiator', 'radif', 'radikal', 'radiks', 'radin', 'radio', 'radis', 'radium', 'radius',
  'radon', 'rafaks', 'rafi', 'rafia', 'rafidi', 'rafik', 'raga', 'ragam', 'ragang', 'ragas',
  'ragi', 'ragib', 'ragil', 'ragu', 'raguk', 'ragum', 'ragung', 'ragut', 'rahab', 'rahak',
  'rahang', 'rahap', 'rahasia', 'rahat', 'rahib', 'rahim', 'rahman', 'rahmat', 'rahwana', 'raib',
  'raih', 'raim', 'rais', 'raja', 'rajab', 'rajah', 'rajalela', 'rajam', 'rajang', 'rajawali',
  'rajim', 'rajin', 'rajok', 'rajuk', 'rajul', 'rajungan', 'rajut', 'rak', 'raka', 'rakaat',
  'rakah', 'rakap', 'rakat', 'raket', 'rakis', 'rakit', 'rakna', 'raksa', 'raksasa', 'raksi',
  'rakuk', 'rakun', 'rakung', 'rakus', 'rakut', 'rakyat', 'ralat', 'ralip', 'ram', 'rama',
  'ramadan', 'ramah', 'ramai', 'ramal', 'ramanda', 'ramania', 'ramas', 'rambah', 'rambai', 'rambak',
  'ramban', 'rambang', 'rambat', 'rambi', 'rambih', 'rambu', 'rambun', 'rambung', 'rambut', 'rambutan',
  'rame', 'rames', 'rami', 'ramin', 'rampa', 'rampai', 'rampak', 'rampang', 'rampas', 'rampat',
  'ramping', 'rampok', 'rampung', 'rampus', 'ramu', 'ramus', 'rana', 'ranah', 'ranai', 'ranap',
  'ranca', 'rancah', 'rancak', 'rancam', 'rancang', 'rancap', 'rancau', 'rancu', 'rancung', 'randa',
  'randah', 'randai', 'randajawa', 'randak', 'randang', 'randat', 'randau', 'randek', 'randi', 'randu',
  'randuk', 'randung', 'rang', 'rangah', 'rangai', 'rangak', 'rangam', 'rangas', 'rangda', 'rangga',
  'ranggah', 'ranggak', 'ranggas', 'ranggi', 'ranggit', 'ranggung', 'rangin', 'rangka', 'rangkai', 'rangkak',
  'rangkam', 'rangkang', 'rangkap', 'rangkas', 'rangkaya', 'rangket', 'rangkiang', 'rangking', 'rangkul', 'rangkum',
  'rangkung', 'rangkup', 'rangkus', 'rangkut', 'rango', 'rangrang', 'rangsang', 'rangsel', 'rangsum', 'rangu',
  'rangum', 'rangup', 'rani', 'ranjang', 'ranjau', 'ranji', 'ranjing', 'ranju', 'ransel', 'ransum',
  'rantai', 'rantak', 'rantam', 'rantang', 'rantas', 'rantau', 'rante', 'ranti', 'ranting', 'rantuk',
  'rantus', 'ranum', 'ranyah', 'ranyau', 'ranyun', 'rap', 'rapah', 'rapai', 'rapak', 'rapal',
  'rapang', 'rapat', 'rapel', 'rapi', 'rapia', 'rapih', 'rapik', 'rapor', 'rapot', 'rapsodi',
  'rapu', 'rapuh', 'rapun', 'rapung', 'rapus', 'rarai', 'rarak', 'raras', 'ras', 'rasa',
  'rasai', 'rasam', 'rasau', 'rasem', 'rasi', 'rasia', 'rasial', 'rasian', 'rasio', 'rasional',
  'rasuk', 'rasul', 'rasyid', 'rat', 'rata', 'ratah', 'ratap', 'ratas', 'ratib', 'ratifikasi',
  'ratna', 'ratu', 'ratus', 'rau', 'raudatul', 'raum', 'raun', 'raung', 'raup', 'raut',
  'rawa', 'rawah', 'rawai', 'rawak', 'rawan', 'rawang', 'rawat', 'rawi', 'rawin', 'rawit',
  'rawon', 'raya', 'rayah', 'rayan', 'rayang', 'rayap', 'rayau', 'rayon', 'rayu', 'rayun',
  'razia', 'reagen', 'reak', 'reaksi', 'reaktor', 'real', 'realis', 'realisasi', 'realitas', 'realiti',
  'reba', 'rebab', 'rebah', 'rebak', 'reban', 'rebana', 'rebas', 'rebat', 'rebeh', 'rebek',
  'rebes', 'rebet', 'rebo', 'rebok', 'rebon', 'rebuk', 'rebung', 'rebus', 'rebut', 'reca',
  'recak', 'receh', 'recet', 'recik', 'recok', 'recup', 'reda', 'redah', 'redaksi', 'redaktur',
  'redam', 'redang', 'redap', 'redas', 'redi', 'redih', 'redik', 'reduk', 'reduksi', 'redum',
  'redup', 'redut', 'referensi', 'refleks', 'refleksi', 'reformasi', 'refraksi', 'refrakter', 'regah', 'regan',
  'regang', 'regas', 'regat', 'regata', 'regel', 'regen', 'regenerasi', 'reges', 'regi', 'regimen',
  'region', 'regional', 'register', 'registrasi', 'reglemen', 'regol', 'regresi', 'regu', 'reguk', 'regulasi',
  'reguler', 'rehab', 'rehabilitasi', 'rehal', 'rehat', 'reja', 'rejah', 'rejam', 'rejan', 'rejang',
  'rejasa', 'rejeh', 'rejeki', 'rejeng', 'rejim', 'rejuk', 'reka', 'rekah', 'rekal', 'rekam',
  'rekan', 'rekap', 'rekat', 'reken', 'rekening', 'rekes', 'reklamasi', 'reklame', 'rekognisi', 'rekomendasi',
  'rekor', 'rekreasi', 'rekrut', 'rektor', 'rekuiem', 'rel', 'rela', 'relai', 'relaks', 'relaksasi',
  'relang', 'relap', 'relas', 'relasi', 'relatif', 'relativitas', 'relau', 'relawan', 'relevan', 'reli',
  'relief', 'religi', 'religius', 'relik', 'relikui', 'relokasi', 'reluk', 'relung', 'rem', 'rema',
  'remah', 'remai', 'remaja', 'remak', 'remang', 'remas', 'rembah', 'rembang', 'rembas', 'rembat',
  'rembes', 'rembet', 'rembih', 'rembuk', 'rembunai', 'rembung', 'rembus', 'rembut', 'remedi', 'remedial',
  'remeh', 'remeng', 'remes', 'remi', 'remis', 'remisi', 'remoh', 'rempa', 'rempah', 'rempak',
  'rempela', 'rempelas', 'rempelu', 'rempenai', 'rempuh', 'rempuk', 'rempus', 'remujung', 'remuk', 'remunggai',
  'rena', 'renah', 'renai', 'renang', 'renas', 'rencah', 'rencak', 'rencam', 'rencana', 'rencang',
  'rencat', 'renceh', 'renceng', 'rencet', 'rencik', 'rencis', 'rencong', 'renda', 'rendah', 'rendam',
  'rendang', 'rendeng', 'rendong', 'renek', 'renes', 'reng', 'rengah', 'rengap', 'rengas', 'rengat',
  'rengeh', 'rengek', 'rengeng', 'rengga', 'renggam', 'renggang', 'renggat', 'renggeh', 'renggek', 'rengges',
  'rengginang', 'renggut', 'rengit', 'rengkah', 'rengkam', 'rengkang', 'rengkas', 'rengkat', 'rengkeh', 'rengkek',
  'rengket', 'rengkiang', 'rengkit', 'rengkoh', 'rengkong', 'rengkudah', 'rengkuh', 'rengkus', 'rengsa', 'rengus',
  'rengut', 'renik', 'renin', 'renjana', 'renjatan', 'renjeng', 'renjis', 'renjong', 'renjul', 'renovasi',
  'renta', 'rentak', 'rentaka', 'rental', 'rentan', 'rentang', 'rentap', 'rentas', 'rente', 'renteng',
  'rentenir', 'rentet', 'renti', 'rentik', 'rentis', 'renung', 'renyah', 'renyai', 'renyak', 'renyam',
  'renyang', 'renyap', 'renyau', 'renyeh', 'renyek', 'renyem', 'renyok', 'renyuk', 'renyut', 'reog',
  'reorganisasi', 'reot', 'repang', 'reparasi', 'repas', 'repek', 'repes', 'repet', 'repeten', 'repetisi',
  'repih', 'repis', 'replika', 'repok', 'repolarisasi', 'reportase', 'reporter', 'reposisi', 'repot', 'represi',
  'represif', 'repro', 'reproduksi', 'reptil', 'reptilia', 'republik', 'repuh', 'repui', 'reput', 'reputasi',
  'rerak', 'reram', 'reramo', 'rerangka', 'rerantu', 'rerata', 'rerongkong', 'rerot', 'rerugi', 'reruntuhan',
  'resa', 'resah', 'resak', 'resam', 'resan', 'resap', 'resbang', 'resek', 'resem', 'resensi',
  'resep', 'resepsi', 'resepsionis', 'reseptif', 'reseptor', 'reserse', 'resersi', 'reservasi', 'reserve', 'reservoir',
  'reses', 'resesi', 'resi', 'residen', 'residivis', 'residu', 'resik', 'resiko', 'resin', 'resinol',
  'resiprok', 'resistan', 'resistansi', 'resistor', 'resmi', 'resolusi', 'resonansi', 'resorsinol', 'respek', 'respirasi',
  'responden', 'respons', 'responsif', 'restan', 'restitusi', 'restoran', 'restorasi', 'restriksi', 'restu', 'restung',
  'resultan', 'resume', 'ret', 'reta', 'retak', 'retal', 'retas', 'retek', 'retensi', 'retet',
  'retih', 'retik', 'retina', 'retok', 'retorik', 'retorika', 'retret', 'retribusi', 'retro', 'retroaktif',
  'retur', 'retus', 'reuni', 'reunifikasi', 'revans', 'revisi', 'revolusi', 'revolver', 'rewak', 'rewan',
  'rewanda', 'rewang', 'rewel', 'rewet', 'reyal', 'reyot', 'rezeki', 'rezim', 'ria', 'riadah',
  'riah', 'riak', 'rial', 'riam', 'rian', 'riang', 'riap', 'rias', 'riba', 'ribang',
  'ribat', 'ribu', 'ribubut', 'ribut', 'rica', 'ricau', 'ricik', 'ricis', 'ricuh', 'rida',
  'ridan', 'ridi', 'riding', 'rido', 'ridwan', 'rigai', 'rigi', 'rigor', 'rihal', 'rihat',
  'rihlah', 'rijal', 'rijang', 'rikuh', 'rileks', 'rili', 'rim', 'rima', 'rimah', 'rimas',
  'rimba', 'rimban', 'rimbas', 'rimbat', 'rimbit', 'rimbu', 'rimbun', 'rimih', 'rimis', 'rimpang',
  'rimpel', 'rimpi', 'rimpuh', 'rimpung', 'rinai', 'rincis', 'rincu', 'rindang', 'rinding', 'rindu',
  'ring', 'ringan', 'ringgik', 'ringgit', 'ringih', 'ringik', 'ringin', 'ringis', 'ringkai', 'ringkas',
  'ringkih', 'ringkik', 'ringking', 'ringkuk', 'ringkus', 'ringsek', 'ringsing', 'rinitis', 'rintang', 'rintas',
  'rintih', 'rintik', 'rintis', 'rinyai', 'riol', 'riong', 'ripai', 'ripit', 'ripuh', 'ripuk',
  'risa', 'risak', 'risalah', 'risau', 'riset', 'risi', 'risik', 'risiko', 'risit', 'riskan',
  'rit', 'rita', 'ritel', 'ritma', 'ritme', 'ritmis', 'ritual', 'ritus', 'riuh', 'riuk',
  'riung', 'rival', 'riwan', 'riwayat', 'roba', 'robah', 'robak', 'robat', 'robek', 'roboh',
  'robok', 'robot', 'rocet', 'roda', 'rodan', 'rodat', 'rodi', 'rodium', 'rodok', 'rodong',
  'roga', 'rogok', 'rogol', 'roh', 'rohani', 'rohaniah', 'rohaniwan', 'rohmat', 'roi', 'rojal',
  'roji', 'rojol', 'rok', 'roker', 'roket', 'roki', 'rokok', 'rol', 'rolet', 'roma',
  'roman', 'romansa', 'romantik', 'romantis', 'romawi', 'rombak', 'rombang', 'romben', 'rombeng', 'rombik',
  'rombo', 'rombong', 'rombus', 'romet', 'romo', 'romok', 'romong', 'rompak', 'rompal', 'rompang',
  'rompeng', 'rompes', 'rompi', 'rompik', 'rompoh', 'rompok', 'rompong', 'rompyok', 'romusa', 'rona',
  'ronce', 'ronda', 'ronde', 'rondo', 'rondok', 'rong', 'rongak', 'rongga', 'ronggang', 'ronggeng',
  'ronggoh', 'ronggok', 'ronggong', 'rongkoh', 'rongkok', 'rongkol', 'rongkong', 'rongos', 'rongrong', 'rongseng',
  'rongsok', 'ronta', 'rontek', 'rontgen', 'rontok', 'ronyeh', 'ronyok', 'ropak', 'ropoh', 'rorod',
  'ros', 'rosa', 'rosario', 'rosbang', 'rosela', 'roseng', 'roseola', 'roset', 'rosin', 'rosok',
  'rosot', 'rotan', 'rotasi', 'roti', 'rotok', 'rotor', 'rowa', 'rowot', 'royak', 'royal',
  'royalti', 'royan', 'royer', 'royong', 'rua', 'ruadat', 'ruah', 'ruai', 'ruak', 'ruam',
  'ruang', 'ruap', 'ruas', 'ruat', 'ruaya', 'ruba', 'rubah', 'rubai', 'rubaiat', 'ruban',
  'rubanat', 'rubel', 'rubiah', 'rubidium', 'rubik', 'rubin', 'rubing', 'rubrik', 'rubu', 'rubuh',
  'rubung', 'rucah', 'ruda', 'rudah', 'rudal', 'rudapaksa', 'rudi', 'rudimen', 'rudin', 'rudu',
  'rudus', 'rugbi', 'rugi', 'rugul', 'ruh', 'ruhani', 'ruhban', 'ruhbanat', 'ruhbaniat', 'ruing',
  'ruit', 'rujah', 'rujak', 'ruji', 'rujuk', 'ruk', 'rukhsah', 'rukiah', 'rukiat', 'ruku',
  'rukuh', 'rukuk', 'rukun', 'rukyah', 'rukyat', 'rum', 'rumah', 'rumal', 'ruman', 'rumba',
  'rumbai', 'rumbang', 'rumbia', 'rumbing', 'rumbu', 'rumbun', 'rumen', 'rumi', 'rumin', 'ruminansia',
  'rumit', 'rumor', 'rumpakan', 'rumpang', 'rumpil', 'rumpun', 'rumput', 'rumrum', 'rumuk', 'rumung',
  'rumus', 'runcing', 'runcit', 'runding', 'rundu', 'runduk', 'rundung', 'rung', 'runggas', 'runggu',
  'rungguhan', 'rungkau', 'rungkuh', 'rungkup', 'rungu', 'rungus', 'rungut', 'runjam', 'runjang', 'runjau',
  'runjung', 'runsing', 'runtai', 'runtak', 'runtang', 'runtas', 'runti', 'runtih', 'runtuh', 'runtuk',
  'runtun', 'runtung', 'runtut', 'runut', 'runyam', 'runyut', 'rupa', 'rupee', 'rupiah', 'rurah',
  'ruri', 'ruru', 'ruruh', 'rurut', 'rusa', 'rusak', 'rusuh', 'rusuk', 'rut', 'rutab',
  'rute', 'rutenium', 'ruti', 'rutin', 'rutuk', 'rutup', 'ruwah', 'ruwat', 'ruwet', 'ruyak',
  'ruyat', 'ruyung', 'ruyup',
  // S
  'saat', 'saba', 'sabah', 'sabak', 'saban', 'sabana', 'sabang', 'sabar', 'sabas', 'sabasani',
  'sabat', 'sabda', 'sabel', 'saben', 'sabet', 'sabi', 'sabil', 'sabit', 'sablon', 'sabo',
  'sabot', 'sabotase', 'sabtu', 'sabuk', 'sabun', 'sabung', 'sabur', 'sabut', 'sadah', 'sadai',
  'sadak', 'sadal', 'sadan', 'sadang', 'sadap', 'sadar', 'sadau', 'sadel', 'sadik', 'sadin',
  'sading', 'sadir', 'sadis', 'sadisme', 'sado', 'sadrah', 'sadu', 'sadur', 'safa', 'safar',
  'safari', 'safi', 'safih', 'safinah', 'safir', 'safrah', 'saga', 'sagai', 'sagang', 'sagar',
  'sagi', 'sago', 'sagu', 'saguer', 'sagun', 'sagur', 'sah', 'sahabat', 'sahaja', 'saham',
  'sahan', 'sahang', 'sahap', 'sahara', 'sahaya', 'sahda', 'sahdu', 'sahi', 'sahib', 'sahibul',
  'sahid', 'sahifah', 'sahih', 'sahir', 'sahit', 'sahmura', 'sahur', 'sahut', 'sai', 'said',
  'saidani', 'saidi', 'saif', 'sail', 'sailing', 'sain', 'saing', 'sains', 'saintis', 'sair',
  'sais', 'saja', 'sajadah', 'sajak', 'sajang', 'sajen', 'saji', 'sak', 'saka', 'sakai',
  'sakal', 'sakap', 'sakar', 'sakat', 'sake', 'sakhawat', 'sakhi', 'sakhlat', 'saki', 'sakinah',
  'saking', 'sakit', 'saklar', 'sakral', 'sakramen', 'sakratulmaut', 'saksama', 'saksi', 'sakti', 'saku',
  'sakura', 'sal', 'sala', 'salada', 'salaf', 'salah', 'salai', 'salak', 'salam', 'salamander',
  'salang', 'salap', 'salar', 'salari', 'salasiah', 'salat', 'salatin', 'saldo', 'sale', 'saleh',
  'salem', 'salep', 'sali', 'salib', 'salih', 'salim', 'salin', 'salina', 'salindra', 'saling',
  'salinitas', 'salinometer', 'salip', 'salir', 'salju', 'salon', 'salto', 'saluir', 'saluk', 'salung',
  'salur', 'salut', 'salvo', 'sama', 'samad', 'samadi', 'samak', 'saman', 'samaniah', 'samar',
  'samara', 'samas', 'samawi', 'samba', 'sambal', 'sambalewa', 'sambang', 'sambar', 'sambat', 'sambau',
  'samben', 'sambet', 'sambi', 'sambil', 'sambit', 'sambuk', 'sambung', 'sambur', 'sambut', 'sami',
  'samin', 'samir', 'samo', 'sampa', 'sampah', 'sampai', 'sampak', 'sampan', 'sampang', 'sampanye',
  'sampar', 'sampat', 'sampe', 'sampean', 'sampek', 'sampel', 'samper', 'sampeyan', 'sampil', 'samping',
  'sampir', 'sampo', 'sampu', 'sampuk', 'sampul', 'sampur', 'samsak', 'samsam', 'samseng', 'samsir',
  'samsiti', 'samsu', 'samudera', 'samudra', 'samuh', 'samum', 'samun', 'samurai', 'sana', 'sanad',
  'sanak', 'sanat', 'sanatorium', 'sanca', 'sanda', 'sandal', 'sandang', 'sandar', 'sandel', 'sander',
  'sandera', 'sandi', 'sanding', 'sando', 'sandung', 'sanduwara', 'sang', 'sanga', 'sangai', 'sangan',
  'sangar', 'sangat', 'sangau', 'sangga', 'sanggah', 'sanggam', 'sanggama', 'sanggan', 'sanggar', 'sanggat',
  'sanggau', 'sanggerah', 'sanggit', 'sanggraloka', 'sanggrok', 'sanggul', 'sanggup', 'sanggurdi', 'sangih', 'sangir',
  'sangit', 'sangka', 'sangkak', 'sangkal', 'sangkala', 'sangkan', 'sangkar', 'sangkil', 'sangkrah', 'sangku',
  'sangkul', 'sangkut', 'sangling', 'sanglir', 'sangon', 'sangrai', 'sangsai', 'sangsang', 'sangsi', 'sangu',
  'sanguin', 'sangulun', 'sangyang', 'sani', 'sanik', 'sanitasi', 'saniter', 'sanjai', 'sanjak', 'sanjang',
  'sanjung', 'sanksi', 'sano', 'sansai', 'sansekerta', 'santa', 'santai', 'santan', 'santap', 'santar',
  'santau', 'santer', 'santet', 'santiaji', 'santing', 'santir', 'santo', 'santok', 'santri', 'santun',
  'santung', 'sanubari', 'sanya', 'sapa', 'sapai', 'sapan', 'sapar', 'sapau', 'sapi', 'sapih',
  'sapir', 'sapit', 'saprofit', 'sapta', 'sapu', 'saput', 'sar', 'sara', 'saraf', 'sarah',
  'sarak', 'saran', 'sarana', 'sarang', 'sarap', 'sarat', 'sarau', 'sarden', 'sardencis', 'sareh',
  'sarekat', 'saren', 'sareng', 'sargut', 'sari', 'sariawan', 'sarik', 'saring', 'sarip', 'saripati',
  'sarira', 'sarit', 'sarjana', 'sarkas', 'sarkasme', 'sarkofagus', 'sarkoma', 'sarma', 'saroja', 'saron',
  'sarong', 'saru', 'saruk', 'sarung', 'sarut', 'sarwa', 'sasak', 'sasana', 'sasar', 'sasau',
  'sasi', 'sasian', 'sasmita', 'sastra', 'sastrawan', 'sat', 'sata', 'satai', 'satak', 'satang',
  'satar', 'sate', 'satelit', 'satih', 'satin', 'satir', 'satire', 'satria', 'satron', 'satu',
  'satwa', 'satyagraha', 'sau', 'saudagar', 'saudara', 'saudari', 'sauh', 'sauk', 'saum', 'sauna',
  'saung', 'saur', 'saus', 'saut', 'sawab', 'sawah', 'sawai', 'sawal', 'sawan', 'sawang',
  'sawar', 'sawat', 'sawi', 'sawit', 'sawo', 'sawut', 'saya', 'sayak', 'sayang', 'sayap',
  'sayat', 'sayembara', 'sayet', 'sayid', 'sayidina', 'sayu', 'sayung', 'sayup', 'sayur', 'seba',
  'sebab', 'sebai', 'sebak', 'sebal', 'sebam', 'sebar', 'sebat', 'sebau', 'sebel', 'sebelah',
  'sebelas', 'sebentar', 'seberang', 'seberhana', 'sebet', 'sebih', 'sebit', 'seblak', 'sebu', 'sebuk',
  'sebum', 'sebun', 'sebura', 'seburas', 'seburus', 'seburut', 'sebut', 'secang', 'seceng', 'secerek',
  'secina', 'sedak', 'sedam', 'sedan', 'sedang', 'sedap', 'sedat', 'sedekah', 'sedelinggam', 'sederhana',
  'sedia', 'sediakala', 'sedih', 'sedikit', 'sedimen', 'sedot', 'sedu', 'seduh', 'sedut', 'sega',
  'segah', 'segak', 'segala', 'segan', 'segar', 'segara', 'segata', 'sege', 'segeh', 'segel',
  'segenap', 'segera', 'segi', 'segianya', 'segmen', 'segregasi', 'sehat', 'seia', 'seismik', 'seismograf',
  'sejahtera', 'sejak', 'sejarah', 'sejat', 'sejati', 'sejingkat', 'sejuk', 'sek', 'seka', 'sekadar',
  'sekak', 'sekakar', 'sekakmat', 'sekal', 'sekala', 'sekali', 'sekalian', 'sekaligus', 'sekalipun', 'sekalor',
  'sekam', 'sekan', 'sekang', 'sekap', 'sekapar', 'sekar', 'sekarang', 'sekarat', 'sekat', 'sekaten',
  'sekati', 'sekaut', 'sekebat', 'sekedeng', 'sekedup', 'sekeh', 'sekel', 'sekelat', 'sekelebat', 'sekelian',
  'sekelumit', 'sekema', 'sekendak', 'sekeng', 'sekeping', 'sekeri', 'sekering', 'sekerup', 'sekesel', 'seketeng',
  'seki', 'sekian', 'sekil', 'sekilwak', 'sekin', 'sekip', 'sekira', 'sekitar', 'sekoci', 'sekoi',
  'sekolah', 'sekon', 'sekongkol', 'sekonyong', 'sekop', 'sekopong', 'sekor', 'sekores', 'sekors', 'sekotah',
  'sekoteng', 'sekrap', 'sekresi', 'sekretariat', 'sekretaris', 'sekring', 'sekrip', 'sekrup', 'seks', 'seksama',
  'seksi', 'seksual', 'sekte', 'sektor', 'sekul', 'sekuler', 'sekunder', 'sekunyit', 'sekuriti', 'sekut',
  'sekutu', 'sel', 'sela', 'selaber', 'selada', 'seladang', 'seladon', 'selagi', 'selai', 'selain',
  'selaju', 'selak', 'selaka', 'selakarang', 'selaku', 'selam', 'selama', 'selamat', 'selamba', 'selampai',
  'selampe', 'selampek', 'selampit', 'selampuri', 'selan', 'selancak', 'selancar', 'selancang', 'selandang', 'selang',
  'selangka', 'selangkang', 'selangkup', 'selap', 'selapa', 'selapan', 'selaput', 'selar', 'selara', 'selarak',
  'selaras', 'selari', 'selarung', 'selasa', 'selasar', 'selasih', 'selat', 'selatan', 'selawat', 'sele',
  'selebaran', 'selebu', 'seledri', 'selekeh', 'selekoh', 'selekor', 'seleksi', 'selektif', 'seleler', 'selembada',
  'selembana', 'selembubu', 'selempada', 'selempang', 'selempuri', 'selendang', 'selender', 'selendro', 'selengat', 'selenggara',
  'selengkatan', 'selenium', 'selenografi', 'selenologi', 'selepa', 'selepat', 'selepe', 'seleper', 'selepetan', 'selepi',
  'selepit', 'selera', 'selerak', 'selerang', 'seleret', 'selesa', 'selesai', 'selesma', 'seletuk', 'seleweng',
  'selfie', 'seli', 'selia', 'seliap', 'selibat', 'selibu', 'selibut', 'selidik', 'seligi', 'seligit',
  'selimang', 'selimpat', 'selimpet', 'selimut', 'selinap', 'selindit', 'selindung', 'seling', 'selingar', 'selingkit',
  'selingkuh', 'selingkup', 'selip', 'selipar', 'selir', 'selira', 'selirak', 'selirat', 'seliri', 'selisih',
  'selisik', 'selisip', 'selisir', 'selit', 'seliwer', 'selo', 'selofan', 'seloka', 'selokan', 'seloki',
  'selom', 'selomot', 'selon', 'selong', 'selongkar', 'selongsong', 'selonong', 'selop', 'seloro', 'seloroh',
  'selot', 'seloyak', 'seloyong', 'seluang', 'seluar', 'selubung', 'seludang', 'seludu', 'seluduk', 'seludup',
  'selui', 'seluk', 'selukat', 'selukung', 'seluloid', 'selulosa', 'selulup', 'selulur', 'selumar', 'selumbari',
  'selumbat', 'selumbu', 'selumput', 'selumu', 'selumur', 'selundat', 'selundup', 'selungkang', 'selungkap', 'selungkup',
  'selup', 'selupan', 'selurah', 'seluruh', 'selusuh', 'selusup', 'selusur', 'selut', 'sema', 'semadi',
  'semah', 'semai', 'semaja', 'semak', 'semakin', 'semalakama', 'semalu', 'semambu', 'semampai', 'semampat',
  'seman', 'semana', 'semanda', 'semandan', 'semandarasa', 'semandera', 'semang', 'semangat', 'semanggi', 'semangka',
  'semangkok', 'semanja', 'semantan', 'semantik', 'semantung', 'semaput', 'semara', 'semaram', 'semarak', 'semasih',
  'semat', 'semata', 'semata-mata', 'semayam', 'semayi', 'sembab', 'sembada', 'sembagi', 'sembah', 'sembahyang',
  'sembai', 'sembak', 'sembam', 'sembap', 'sembar', 'sembarang', 'sembari', 'sembat', 'sembawang', 'sembayan',
  'sembelih', 'sembelit', 'sember', 'semberani', 'semberap', 'semberip', 'semberono', 'sembeta', 'sembiang', 'sembilan',
  'sembilang', 'sembilat', 'sembilik', 'sembilu', 'sembir', 'sembirat', 'semboja', 'semboyan', 'sembrani', 'sembrono',
  'sembuang', 'sembuh', 'sembul', 'sembung', 'sembunyi', 'sembur', 'semburat', 'semburit', 'semedera', 'semejak',
  'semeleh', 'sememeh', 'semen', 'semena', 'semenanjung', 'semenda', 'semenggah', 'semenjak', 'sementang', 'sementara',
  'sementelah', 'sementung', 'semerbak', 'semerdanta', 'semesta', 'semester', 'semi', 'semidiurnal', 'semifinal', 'semilir',
  'seminar', 'seminari', 'semiotik', 'semir', 'semok', 'sempadan', 'sempak', 'sempal', 'sempalai', 'sempana',
  'sempang', 'sempat', 'sempel', 'sempelah', 'sempena', 'semper', 'semperit', 'semperong', 'sempil', 'sempit',
  'semplak', 'sempoa', 'sempoyongan', 'semprit', 'semprong', 'semprot', 'sempul', 'sempur', 'sempuras', 'sempurna',
  'semrawut', 'semringah', 'semu', 'semua', 'semudera', 'semuka', 'semula', 'semunian', 'semur', 'semut',
  'sen', 'sena', 'senak', 'senam', 'senandika', 'senandung', 'senang', 'senangin', 'senantan', 'senantiasa',
  'senapan', 'senapati', 'senar', 'senarai', 'senat', 'senator', 'senawan', 'senawar', 'senawat', 'senda',
  'sendal', 'sendalu', 'sendam', 'sendang', 'sendar', 'sendarat', 'sendat', 'sendawa', 'sendayan', 'sendel',
  'sendeng', 'sender', 'senderik', 'senderung', 'senderut', 'sendi', 'sendiri', 'sendok', 'sendon', 'sendorong',
  'sendratari', 'sendu', 'senduduk', 'senduk', 'senen', 'senentiasa', 'senewen', 'seng', 'sengaja', 'sengak',
  'sengal', 'sengam', 'sengangar', 'sengap', 'sengarat', 'sengaring', 'sengat', 'sengau', 'sengerek', 'senget',
  'senggak', 'senggang', 'senggar', 'senggau', 'senggayut', 'senggerahan', 'senggeruk', 'sengget', 'senggol', 'senggora',
  'senggugu', 'senggugut', 'sengguk', 'senggulung', 'senggut', 'sengih', 'sengir', 'sengit', 'sengkak', 'sengkang',
  'sengkar', 'sengkarut', 'sengkayan', 'sengked', 'sengkek', 'sengkela', 'sengkelang', 'sengkelat', 'sengkelit', 'sengkenit',
  'sengker', 'sengkeret', 'sengketa', 'sengkil', 'sengkilit', 'sengkuang', 'sengkuap', 'sengon', 'sengsai', 'sengsam',
  'sengsara', 'sengsem', 'sengsurit', 'senguk', 'sengungut', 'sengut', 'seni', 'senigai', 'senil', 'seniman',
  'senin', 'senior', 'senioren', 'seniwati', 'senja', 'senjak', 'senjakala', 'senjang', 'senjata', 'senjolong',
  'senjong', 'senohong', 'senonoh', 'senoyong', 'sensasi', 'sensasional', 'sense', 'sensi', 'sensibel', 'sensitif',
  'sensitivitas', 'sensor', 'sensoris', 'sensual', 'sensur', 'sensus', 'senta', 'sentada', 'sentadu', 'sentagi',
  'sentak', 'sentaka', 'sental', 'sentali', 'sentana', 'sentap', 'sentara', 'senter', 'senti', 'sentiabu',
  'sentiare', 'sentiasa', 'sentigram', 'sentil', 'sentiliter', 'sentimen', 'sentimental', 'sentimeter', 'senting', 'sentiong',
  'sentol', 'sentong', 'sentosa', 'sentra', 'sentral', 'sentralisasi', 'sentrifugal', 'sentripetal', 'sentuh', 'sentuk',
  'sentul', 'sentung', 'senu', 'senuh', 'senuhun', 'senuk', 'senunggang', 'senur', 'senyampang', 'senyap',
  'senyar', 'senyawa', 'senyuman', 'senyum', 'senyur', 'seok', 'sep', 'sepa', 'sepada', 'sepah',
  'sepai', 'sepak', 'sepakat', 'sepal', 'sepam', 'sepan', 'sepanduk', 'sepang', 'sepanjang', 'separo',
  'separuh', 'sepat', 'sepata', 'sepatah', 'sepatu', 'sepbur', 'sepeda', 'sepegoh', 'sepek', 'sepekuk',
  'sepel', 'sepele', 'sepen', 'sepenuh', 'seperah', 'seperai', 'seperantu', 'seperempat', 'seperti', 'sepesan',
  'sepet', 'sepetir', 'sepi', 'sepih', 'sepik', 'sepikul', 'sepil', 'sepilis', 'sepir', 'sepit',
  'sepoi', 'sepon', 'seprai', 'september', 'septet', 'septik', 'septum', 'sepuh', 'sepui', 'sepuk',
  'sepul', 'sepuluh', 'sepupu', 'sepur', 'seput', 'sera', 'serabai', 'serabi', 'serabut', 'seraga',
  'seragam', 'serah', 'serahi', 'serai', 'serak', 'serakah', 'seram', 'serama', 'serambi', 'serampah',
  'serampang', 'serampat', 'serampin', 'serampu', 'serampuk', 'seran', 'serana', 'seranah', 'serandang', 'serandau',
  'serandung', 'serang', 'serangga', 'serangguh', 'seranggung', 'serangkak', 'serangkum', 'serangkup', 'serani', 'seranjung',
  'seranta', 'serantan', 'serap', 'serapah', 'serapat', 'serasah', 'serasi', 'serat', 'serati', 'seratung',
  'serau', 'seraung', 'seraut', 'serawa', 'serawak', 'serawal', 'serawan', 'serawat', 'seraya', 'serba',
  'serbak', 'serban', 'serbaneka', 'serbat', 'serbet', 'serbi', 'serbu', 'serbuk', 'serdadu', 'serdak',
  'serdam', 'serdawa', 'serdi', 'serduit', 'sere', 'sereat', 'serebal', 'serebelum', 'serebrum', 'seregang',
  'sereh', 'serem', 'seremoni', 'seremonial', 'serempet', 'serempak', 'serempu', 'serendah', 'serendeng', 'sereng',
  'serengam', 'serengeh', 'serengit', 'serenjak', 'serenta', 'serep', 'seresah', 'seret', 'sergah', 'sergam',
  'sergap', 'seri', 'serial', 'seriat', 'seriawan', 'seribulan', 'seriding', 'serigading', 'serigala', 'serigunting',
  'serik', 'serikai', 'serikandi', 'serikaya', 'serikecil', 'serimpet', 'serimpi', 'serindai', 'serindit', 'sering',
  'seringa', 'seringai', 'seringih', 'seringkali', 'seriosa', 'serit', 'serium', 'serius', 'serkah', 'serkai',
  'serkap', 'serkup', 'serlah', 'serling', 'sermangin', 'sermet', 'sero', 'serobok', 'serobot', 'serocok',
  'seroda', 'serodok', 'seroja', 'serok', 'seroka', 'serologi', 'serombong', 'serompak', 'serondeng', 'serondok',
  'serondol', 'serondong', 'serong', 'seronggong', 'seronok', 'seropot', 'serot', 'seroyong', 'serpa', 'serpai',
  'serpih', 'serpuk', 'sersan', 'serse', 'serta', 'sertifikat', 'sertu', 'seru', 'seruak', 'serual',
  'seruan', 'seruda', 'serudi', 'seruduk', 'serugat', 'seruh', 'serui', 'seruit', 'seruk', 'serul',
  'seruling', 'serum', 'serumah', 'serumpu', 'serun', 'serunai', 'serunda', 'serundang', 'serundeng', 'seruni',
  'serunjang', 'seruntun', 'serupa', 'serupih', 'seruru', 'serut', 'serutu', 'seruyuk', 'servis', 'sesah',
  'sesai', 'sesak', 'sesal', 'sesam', 'sesama', 'sesap', 'sesar', 'sesat', 'sesawi', 'sesbania',
  'seser', 'sesi', 'sesira', 'sesium', 'sesoca', 'sespan', 'sesuai', 'sesuatu', 'sesumbar', 'set',
  'seta', 'setabelan', 'setagen', 'setagi', 'setai', 'setak', 'setaka', 'setal', 'setambul', 'setan',
  'setang', 'setangan', 'setanggi', 'setapak', 'setar', 'setara', 'setaria', 'setat', 'setater', 'setawar',
  'setek', 'setel', 'setela', 'seteleng', 'setem', 'setempat', 'seten', 'setengah', 'seteng', 'seter',
  'seteria', 'seterik', 'seterika', 'seteru', 'seterup', 'seti', 'setia', 'setiabu', 'setiap', 'setiar',
  'setiausaha', 'setiawan', 'setik', 'setim', 'setimbang', 'setimpal', 'seting', 'setinggi', 'setip', 'setir',
  'setoka', 'setolop', 'setom', 'seton', 'setop', 'setor', 'setori', 'setra', 'setrap', 'setren',
  'setreng', 'setrik', 'setrika', 'setrimin', 'setrip', 'setruk', 'setrum', 'setrup', 'setu', 'setuju',
  'setul', 'setum', 'setung', 'setup', 'sewa', 'sewah', 'sewaka', 'sewal', 'sewar', 'sewat',
  'sewot', 'sewajarnya', 'sia', 'siaga', 'siah', 'siak', 'sial', 'sialang', 'sialit', 'siam',
  'siamang', 'sian', 'sianang', 'siang', 'sianida', 'siap', 'siapa', 'siar', 'siasat', 'siat',
  'sibak', 'sibar', 'siber', 'sibir', 'sibu', 'sibuk', 'sibur', 'sicerek', 'sida', 'sidaguri',
  'sidai', 'sidak', 'sidang', 'sidat', 'siddi', 'sidi', 'sidik', 'siding', 'sidomukti', 'sidratulmuntaha',
  'sifat', 'sifer', 'sifilis', 'sifon', 'sigai', 'sigak', 'sigap', 'sigar', 'sigaret', 'siger',
  'sigi', 'sigma', 'signal', 'signifikan', 'sigot', 'sigung', 'sih', 'sihir', 'sijil', 'sikah',
  'sikai', 'sikak', 'sikap', 'sikas', 'sikat', 'sikik', 'sikin', 'sikit', 'siklon', 'siklus',
  'sikot', 'siksa', 'siku', 'sikudidi', 'sikudomba', 'sikut', 'sila', 'silabel', 'silaf', 'silah',
  'silam', 'silampukau', 'silang', 'silap', 'silat', 'silaturahmi', 'silau', 'silet', 'silih', 'silik',
  'silika', 'silikat', 'silikon', 'silinder', 'silir', 'silo', 'siluman', 'silungkang', 'silvikultur', 'simak',
  'simalakama', 'simbah', 'simbai', 'simbang', 'simbar', 'simbat', 'simbion', 'simbiosis', 'simbol', 'simbolis',
  'simbukan', 'simbur', 'simetri', 'simetris', 'simfoni', 'simpai', 'simpak', 'simpan', 'simpang', 'simpati',
  'simpatik', 'simpatisan', 'simpel', 'simping', 'simpir', 'simpleks', 'simplistis', 'simposium', 'simptom', 'simpuh',
  'simpuk', 'simpul', 'simpur', 'simulasi', 'simulator', 'simultan', 'sinaga', 'sinagoge', 'sinambung', 'sinanaga',
  'sinar', 'sinatan', 'sinau', 'sinda', 'sindap', 'sinden', 'sinder', 'sindik', 'sindikasi', 'sindikat',
  'sindir', 'sindrom', 'sineas', 'sinekdoke', 'sinema', 'sinematografi', 'sinergi', 'sinetron', 'sing', 'singa',
  'singahak', 'singga', 'singgah', 'singgan', 'singgang', 'singgasana', 'singgel', 'singgir', 'singgit', 'singgul',
  'singgung', 'singit', 'singkak', 'singkap', 'singkat', 'singkek', 'singkel', 'singkil', 'singkir', 'singkong',
  'singkur', 'singsat', 'singse', 'singset', 'singsing', 'singularis', 'sini', 'sinis', 'sinisme', 'sinjang',
  'sinkop', 'sinkope', 'sinkron', 'sinkronisasi', 'sinodal', 'sinode', 'sinolog', 'sinologi', 'sinom', 'sinonim',
  'sinopsis', 'sinovia', 'sintagmatis', 'sintaks', 'sintaksis', 'sintal', 'sintang', 'sintar', 'sintas', 'sintese',
  'sintesis', 'sintetis', 'sinting', 'sintir', 'sinto', 'sintonik', 'sintren', 'sintua', 'sintuk', 'sintung',
  'sinuhun', 'sinus', 'sinusitis', 'sinyal', 'sinyalemen', 'sinyalir', 'sinyo', 'sioca', 'siomai', 'siomay',
  'sion', 'sip', 'sipahi', 'sipai', 'sipat', 'sipi', 'sipil', 'sipir', 'sipit', 'sipoa',
  'sipongang', 'sipu', 'sipulut', 'siput', 'sir', 'sira', 'sirah', 'siram', 'sirap', 'sirat',
  'siratalmustakim', 'siraut', 'sirene', 'sirep', 'siri', 'sirib', 'sirih', 'sirik', 'siring', 'sirip',
  'sirkam', 'sirke', 'sirkuit', 'sirkulasi', 'sirkuler', 'sirkumfiks', 'sirkus', 'sirna', 'sirobok', 'sirop',
  'siru', 'sirup', 'sisa', 'sisal', 'sisi', 'sisih', 'sisik', 'sisil', 'sisip', 'sisir',
  'sista', 'sistem', 'sistematis', 'sistematik', 'sistemik', 'sistol', 'sisurut', 'siswa', 'siswi', 'sita',
  'sitak', 'sitar', 'sitat', 'siti', 'sitinggil', 'sitir', 'sito', 'sitologi', 'sitoplasma', 'sitrat',
  'sitrin', 'sitrun', 'situ', 'situasi', 'situs', 'siuh', 'siuk', 'siul', 'siuman', 'siung',
  'siur', 'siut', 'siwalan', 'siwer', 'skala', 'skandal', 'skema', 'skenario', 'skeptis', 'sketsa',
  'ski', 'skizofrenia', 'skor', 'skorsing', 'skrip', 'skripsi', 'skuter', 'slalom', 'slang', 'slendro',
  'slogan', 'slot', 'smokel', 'soal', 'soang', 'soba', 'soban', 'sobat', 'sobek', 'sobok',
  'soda', 'sodet', 'sodium', 'sodom', 'sodomi', 'sodor', 'sofa', 'sofis', 'sofisme', 'sofistikasi',
  'soga', 'sogang', 'sogek', 'sogok', 'sohar', 'sohib', 'sohor', 'sohun', 'soja', 'sok',
  'soka', 'sokah', 'soker', 'soket', 'soko', 'sokong', 'sol', 'solah', 'solak', 'solang',
  'solar', 'solat', 'solder', 'solek', 'solenoid', 'solfegio', 'solid', 'solidaritas', 'soliditas', 'solilokui',
  'solis', 'soliter', 'solo', 'solok', 'solot', 'solusi', 'solven', 'som', 'soma', 'somah',
  'somasi', 'somatis', 'sombol', 'sombong', 'someng', 'somnambulisme', 'sompek', 'sompeng', 'somplak', 'somplok',
  'sompoh', 'sompok', 'sompong', 'sompret', 'sonar', 'sonata', 'sonatine', 'sondai', 'sondang', 'sonde',
  'sondel', 'sonder', 'sondok', 'sondol', 'sondong', 'soneta', 'song', 'songar', 'songel', 'songgeng',
  'songket', 'songkok', 'songkol', 'songkom', 'songkong', 'songkro', 'songong', 'songot', 'songsang', 'songsong',
  'sonik', 'sonor', 'sontak', 'sontek', 'sontok', 'sontoloyo', 'sop', 'sopak', 'sopan', 'sopi',
  'sopir', 'soprano', 'sorak', 'sorang', 'sore', 'soren', 'sorgum', 'sori', 'sorog', 'sorok',
  'sorong', 'sorot', 'sortir', 'sosiawan', 'sosio', 'sosiolog', 'sosiologi', 'sosis', 'sosoh', 'sosok',
  'sosor', 'soto', 'sotoh', 'sotong', 'sowan', 'soyak', 'soyat', 'spageti', 'spanduk', 'sparing',
  'spasi', 'spasial', 'spasma', 'spastik', 'spatbor', 'spatula', 'spek', 'spektakel', 'spektakuler', 'spektrum',
  'spekulasi', 'spekulan', 'sperma', 'spesial', 'spesialis', 'spesies', 'spesifik', 'spesifikasi', 'spidometer', 'spidol',
  'spion', 'spionase', 'spiral', 'spirit', 'spiritual', 'spiritus', 'spirometer', 'spons', 'sponsor', 'spontan',
  'spora', 'sporadis', 'sport', 'sportif', 'spot', 'sprinter', 'sputnik', 'sputum', 'sreg', 'srempet',
  'sri', 'srigading', 'srikandi', 'srikaya', 'srimpi', 'sring', 'stabil', 'stabilitas', 'stadion', 'stadium',
  'staf', 'stagnan', 'stagnasi', 'stalagmit', 'stalaktit', 'stalinisme', 'stambuk', 'stamina', 'stan', 'standar',
  'standardisasi', 'stang', 'stanza', 'stapler', 'star', 'starter', 'stasi', 'stasioner', 'stasiun', 'statis',
  'statistik', 'stator', 'status', 'stela', 'stema', 'stempel', 'sten', 'steno', 'stenografi', 'stensi',
  'stensil', 'step', 'stepa', 'steradian', 'stereo', 'stereotip', 'steril', 'sterilisasi', 'sterling', 'steroid',
  'stetoskop', 'stibium', 'stigma', 'stik', 'stiker', 'stil', 'stilisasi', 'stilistika', 'stimulan', 'stimulasi',
  'stimulatif', 'stimulus', 'stipel', 'stipendium', 'stoa', 'stoikiometri', 'stok', 'stol', 'stola', 'stolon',
  'stomata', 'stop', 'stopkontak', 'stoples', 'stori', 'strata', 'strategi', 'strategis', 'stratifikasi', 'strato',
  'stratosfer', 'stratum', 'stratus', 'stres', 'streptomisin', 'striker', 'strip', 'stroberi', 'strobo', 'strok',
  'strom', 'strong', 'strontium', 'struktur', 'struktural', 'struma', 'stuba', 'studen', 'studi', 'studio',
  'stuko', 'stupa', 'sua', 'suah', 'suai', 'suak', 'suaka', 'sual', 'suam', 'suami',
  'suang', 'suangi', 'suap', 'suar', 'suara', 'suarga', 'suari', 'suasa', 'suasana', 'suat',
  'suatu', 'sub', 'subak', 'subal', 'subam', 'suban', 'subang', 'subbab', 'subbagian', 'subdirektorat',
  'subentri', 'subetnik', 'subgenus', 'subgrup', 'subhanahu', 'subhat', 'subjek', 'subjektif', 'subkelas', 'subkultur',
  'sublema', 'sublim', 'sublimasi', 'sublimat', 'subordinasi', 'subordinat', 'subseksi', 'subsidi', 'subsisten', 'subskrip',
  'substandar', 'substansi', 'substantif', 'substitusi', 'substrat', 'subtil', 'subtropis', 'subuh', 'subur', 'subversi',
  'subversif', 'subyek', 'suci', 'suda', 'sudagar', 'sudah', 'sudang', 'sudara', 'sudet', 'sudi',
  'sudip', 'sudra', 'sudu', 'suduk', 'sudung', 'sudut', 'suf', 'sufal', 'sufi', 'sufiks',
  'sufisme', 'sufrah', 'suga', 'sugar', 'sugesti', 'sugi', 'sugih', 'sugra', 'suguh', 'sugul',
  'sugun', 'suh', 'suhad', 'suhu', 'suhuf', 'suhun', 'suing', 'suir', 'sujen', 'suji',
  'sujud', 'suka', 'sukacita', 'sukamandi', 'sukan', 'sukar', 'sukarela', 'sukat', 'sukduf', 'suke',
  'suki', 'sukma', 'sukses', 'suksesi', 'suku', 'sukun', 'sula', 'sulah', 'sulam', 'sulang',
  'sulap', 'sulat', 'sulbi', 'sulfat', 'sulfida', 'sulfit', 'sulfur', 'suli', 'sulih', 'suling',
  'sulit', 'sultan', 'sultani', 'sulu', 'sulub', 'suluh', 'suluk', 'sulung', 'sulup', 'sulur',
  'sulut', 'sum', 'sumah', 'sumak', 'sumanda', 'sumarah', 'sumasi', 'sumba', 'sumbang', 'sumbangsih',
  'sumbar', 'sumbat', 'sumber', 'sumbi', 'sumbing', 'sumbu', 'sumbuk', 'sumbul', 'sumbung', 'sumbur',
  'sumbut', 'sumeh', 'sumengit', 'sumir', 'sumo', 'sumpah', 'sumpal', 'sumpel', 'sumpet', 'sumpil',
  'sumping', 'sumpit', 'sumringah', 'sumsum', 'sumur', 'sumurung', 'sun', 'sunah', 'sunam', 'sunan',
  'sunat', 'sundai', 'sundak', 'sundal', 'sundang', 'sundep', 'sundik', 'sundul', 'sundung', 'sundut',
  'sungai', 'sungga', 'sunggi', 'sungging', 'sunggit', 'sungguh', 'sungil', 'sungkah', 'sungkai', 'sungkal',
  'sungkan', 'sungkap', 'sungkawa', 'sungkem', 'sungkit', 'sungkuk', 'sungkum', 'sungkun', 'sungkup', 'sungkur',
  'sunglap', 'sungsang', 'sungu', 'sungut', 'suni', 'sunjam', 'sunkist', 'sunnah', 'sunni', 'sunti',
  'suntih', 'suntik', 'sunting', 'suntuk', 'sunu', 'sunyi', 'sup', 'supa', 'supai', 'supaya',
  'supel', 'super', 'superior', 'superlatif', 'supermarket', 'supernova', 'superskrip', 'supersonik', 'supervisi', 'supervisor',
  'supir', 'suplai', 'suplemen', 'supremasi', 'surah', 'surahi', 'surai', 'suralaya', 'suraloka', 'suram',
  'surambi', 'surat', 'surati', 'surau', 'suren', 'surga', 'surgawi', 'suri', 'suria', 'surian',
  'surih', 'surili', 'suris', 'surjan', 'surplus', 'surrealisme', 'surti', 'suruh', 'suruk', 'surup',
  'surut', 'survei', 'surya', 'suryakanta', 'sus', 'susah', 'susastra', 'suseptibilitas', 'susila', 'suspensi',
  'suster', 'susu', 'susuh', 'susuk', 'susul', 'susun', 'susup', 'susur', 'susut', 'sut',
  'sutan', 'suten', 'sutil', 'sutra', 'sutradara', 'suun', 'suuzan', 'suvenir', 'suwir', 'suwita',
  'suwuk', 'suwun', 'suwung', 'swabantu', 'swadaya', 'swadesi', 'swakarsa', 'swakarya', 'swakelola', 'swalayan',
  'swasembada', 'swasta', 'swastika', 'swatantra', 'sweter', 'syabah', 'syabas', 'syafaat', 'syafakat', 'syafii',
  'syafik', 'syah', 'syahadat', 'syahbandar', 'syahda', 'syahdan', 'syahdu', 'syahid', 'syahriah', 'syahwat',
  'syaikh', 'syair', 'syaitan', 'syak', 'syaka', 'syakar', 'syakduf', 'syakhsi', 'syakwasangka', 'syal',
  'syam', 'syamail', 'syamsi', 'syamsiah', 'syamsir', 'syamsu', 'syarab', 'syaraf', 'syarah', 'syarak',
  'syarat', 'syariat', 'syarif', 'syarifah', 'syarik', 'syarikat', 'syatar', 'syawal', 'syekh', 'syiar',
  'syiah', 'syirik', 'syiwar', 'syok', 'syor', 'syubahat', 'syubhat', 'syuhada', 'syukur', 'syumul',
  'syura', 'syurga', 'syuriah', 'syuruq',
  // T
  'taala', 'taaruf', 'taasub', 'taat', 'taawud', 'taazur', 'tabah', 'tabak', 'tabal', 'taban',
  'tabaruk', 'tabayun', 'tabe', 'tabel', 'tabela', 'tabernakel', 'tabi', 'tabia', 'tabiat', 'tabib',
  'tabii', 'tabiin', 'tabik', 'tabir', 'tablig', 'tablet', 'tablo', 'tabloid', 'tabo', 'tabok',
  'tabrak', 'tabu', 'tabuh', 'tabun', 'tabung', 'tabur', 'tabut', 'tadah', 'tadarus', 'tadbir',
  'tadi', 'tadir', 'tadung', 'tadwin', 'tafahus', 'tafakur', 'tafsir', 'tag', 'tagak', 'tagal',
  'tagan', 'tagar', 'tageh', 'tagih', 'tagut', 'tah', 'tahajud', 'tahak', 'tahalul', 'tahan',
  'tahana', 'tahang', 'tahap', 'tahar', 'taharah', 'tahbis', 'tahi', 'tahiat', 'tahil', 'tahir',
  'tahkik', 'tahkim', 'tahlil', 'tahmid', 'tahniah', 'tahnik', 'tahrif', 'tahsil', 'tahta', 'tahu',
  'tahun', 'tai', 'taiga', 'taiko', 'taipan', 'tair', 'tairu', 'tais', 'taja', 'tajak',
  'tajali', 'tajam', 'tajau', 'tajen', 'taji', 'tajin', 'tajnis', 'tajribah', 'tajuk', 'tajung',
  'tajur', 'tajwid', 'tak', 'takabur', 'takah', 'takak', 'takal', 'takang', 'takar', 'takarir',
  'takat', 'takbir', 'takbiratulihram', 'takdim', 'takdir', 'takdis', 'takeh', 'takel', 'takhayul', 'takhta',
  'taki', 'takik', 'takir', 'takjub', 'taklid', 'taklif', 'taklik', 'taklikat', 'taklim', 'taklimat',
  'takluk', 'takma', 'takmir', 'takoah', 'takol', 'takraw', 'takrif', 'takrim', 'takrir', 'taksa',
  'taksi', 'taksidermi', 'taksir', 'takson', 'taksonomi', 'taktik', 'taktil', 'taktis', 'takuh', 'takuk',
  'takung', 'takur', 'takut', 'takwa', 'takwil', 'takwim', 'takwin', 'takyin', 'takziah', 'takzim',
  'takzir', 'tal', 'tala', 'talai', 'talak', 'talam', 'talang', 'talas', 'talasemia', 'talbiah',
  'talek', 'talen', 'talenan', 'talenta', 'tali', 'talib', 'talibun', 'talium', 'talk', 'talkin',
  'talon', 'talu', 'talud', 'taluk', 'talun', 'talut', 'tam', 'tamadun', 'tamak', 'tamam',
  'taman', 'tamar', 'tamarinda', 'tamasya', 'tamat', 'tamatul', 'tambah', 'tambak', 'tambal', 'tamban',
  'tambang', 'tambar', 'tambat', 'tambera', 'tambi', 'tambo', 'tambuh', 'tambul', 'tambun', 'tambung',
  'tambur', 'tambus', 'tameng', 'tamiang', 'tamil', 'tampa', 'tampah', 'tampak', 'tampal', 'tampan',
  'tampang', 'tampar', 'tampas', 'tampel', 'tampi', 'tampik', 'tampil', 'tampin', 'tamping', 'tampon',
  'tampu', 'tampuk', 'tampung', 'tampus', 'tamsil', 'tamu', 'tamuk', 'tamyiz', 'tan', 'tanah',
  'tanai', 'tanak', 'tanam', 'tanang', 'tanau', 'tanbiat', 'tancang', 'tancap', 'tanda', 'tandak',
  'tandan', 'tandang', 'tandas', 'tandem', 'tandik', 'tandil', 'tanding', 'tandon', 'tandu', 'tanduk',
  'tandun', 'tandur', 'tandus', 'tang', 'tangan', 'tangap', 'tangar', 'tangas', 'tangeh', 'tangen',
  'tangga', 'tanggah', 'tanggal', 'tanggam', 'tanggang', 'tanggap', 'tanggar', 'tanggetong', 'tanggo', 'tangguk',
  'tanggul', 'tanggulang', 'tanggung', 'tangis', 'tangkai', 'tangkal', 'tangkap', 'tangkar', 'tangkas', 'tangki',
  'tangkil', 'tangkis', 'tangkue', 'tangkuk', 'tangkul', 'tangkup', 'tangkur', 'tanglung', 'tango', 'tangsa',
  'tangsel', 'tangsi', 'tangu', 'tani', 'tania', 'tanin', 'tanjak', 'tanji', 'tanjidor', 'tanju',
  'tanjul', 'tanjung', 'tanjur', 'tank', 'tanker', 'tanpa', 'tanpadaksa', 'tansi', 'tantang', 'tante',
  'tanti', 'tantiem', 'tantra', 'tantrisme', 'tanur', 'tanwin', 'tanya', 'taocang', 'taoco', 'taoge',
  'taoke', 'taosi', 'tapa', 'tapah', 'tapai', 'tapak', 'tapal', 'tapang', 'tape', 'taper',
  'tapi', 'tapih', 'tapin', 'tapioka', 'tapir', 'tapis', 'taptu', 'tapuk', 'tapung', 'tapus',
  'tara', 'taraf', 'tarah', 'tarak', 'taram', 'tarang', 'tarantula', 'tarap', 'taras', 'tarasul',
  'tarawih', 'tarbil', 'tarbus', 'tarcis', 'tarekat', 'target', 'tari', 'tarif', 'tarik', 'tarikh',
  'taring', 'tarip', 'taris', 'tarkas', 'tarkasy', 'tarkhim', 'taro', 'tarok', 'tarot', 'tarpal',
  'tarra', 'tarsus', 'tart', 'tartar', 'tartil', 'tartir', 'taru', 'tarub', 'taruh', 'taruk',
  'tarum', 'taruna', 'tarung', 'tarup', 'tas', 'tasa', 'tasai', 'tasak', 'tasalsul', 'tasamuh',
  'tasawuf', 'tasbeh', 'tasbih', 'tasdid', 'tasdik', 'tashih', 'tasik', 'taslim', 'tasmak', 'tasmik',
  'tasrif', 'tasyahud', 'tasyakur', 'tasyayuh', 'tasydid', 'tasyhid', 'tasyrih', 'tasyrik', 'tata', 'tatah',
  'tatai', 'tatak', 'tatal', 'tatami', 'tatang', 'tatap', 'tatar', 'tatas', 'tatau', 'tate',
  'tatih', 'tating', 'tato', 'tatu', 'tatkala', 'tau', 'taufan', 'taufik', 'tauge', 'tauhid',
  'tauk', 'tauke', 'taul', 'tauladan', 'tauliah', 'taun', 'taung', 'taup', 'taurat', 'taur',
  'taurus', 'taut', 'tautologi', 'tawa', 'tawadu', 'tawaf', 'tawajuh', 'tawak', 'tawakal', 'tawan',
  'tawang', 'tawar', 'tawarikh', 'tawaruk', 'tawas', 'tawasul', 'tawes', 'tawon', 'tawur', 'tayammum',
  'tayamum', 'tayang', 'tayib', 'tayibah', 'tayub', 'tayum', 'taziah', 'tazir', 'teba', 'tebah',
  'tebak', 'tebal', 'teban', 'tebang', 'tebar', 'tebas', 'tebat', 'tebeng', 'tebera', 'teberau',
  'tebing', 'tebok', 'tebon', 'tebu', 'tebuan', 'tebuk', 'tebung', 'tebus', 'tedak', 'tedarus',
  'tedas', 'tedeng', 'teduh', 'tedung', 'tega', 'tegah', 'tegak', 'tegal', 'tegang', 'tegap',
  'tegar', 'tegarun', 'tegas', 'tegel', 'tegil', 'tegor', 'teguh', 'teguk', 'tegun', 'tegur',
  'teh', 'teja', 'teji', 'tek', 'teka', 'tekad', 'tekah', 'tekak', 'tekam', 'tekan',
  'tekang', 'tekap', 'tekar', 'tekat', 'tekebur', 'tekek', 'tekel', 'teken', 'teker', 'tekes',
  'teki', 'tekik', 'tekis', 'teknetium', 'teknik', 'teknikus', 'teknis', 'teknisi', 'teknokrat', 'teknologi',
  'teko', 'tekoan', 'tekoh', 'tekokak', 'tekor', 'tekoran', 'tekpi', 'tekpo', 'teks', 'tekstil',
  'tekstur', 'tekte', 'tektek', 'teku', 'tekua', 'tekuk', 'tekukur', 'tekun', 'tekung', 'tekup',
  'tekur', 'tela', 'telaah', 'telabang', 'telabat', 'teladan', 'telaga', 'telah', 'telak', 'telakan',
  'telakup', 'telan', 'telang', 'telangkai', 'telangkup', 'telanjang', 'telanjur', 'telantar', 'telap', 'telapa',
  'telapak', 'telas', 'telat', 'telatah', 'telaten', 'telau', 'tele', 'teledor', 'teledu', 'telefon',
  'telefoni', 'telegraf', 'telegrafi', 'telegrafis', 'telegram', 'telekan', 'telekap', 'telekomunikasi', 'teleks', 'teleku',
  'telekung', 'telempap', 'telempong', 'telenan', 'teleng', 'telengkup', 'telentang', 'telepa', 'telepati', 'telepok',
  'telepon', 'telepuk', 'teler', 'telerang', 'teles', 'teleskop', 'televisi', 'teli', 'telik', 'telikung',
  'telimpuh', 'telinak', 'telinga', 'telingkuh', 'telisik', 'teliti', 'telor', 'telotak', 'telu', 'teluh',
  'teluk', 'teluki', 'telukup', 'telung', 'telungkup', 'telunjuk', 'telur', 'telus', 'telusuk', 'telusur',
  'telut', 'telutuh', 'telutur', 'telutut', 'tema', 'temaah', 'temabur', 'temaha', 'temak', 'temako',
  'temali', 'teman', 'temangau', 'temangga', 'temara', 'temaram', 'temas', 'temasya', 'tematik', 'tematu',
  'tembadau', 'tembaga', 'tembak', 'tembakang', 'tembakau', 'tembakul', 'tembam', 'tembang', 'tembarau', 'tembasah',
  'tembatar', 'tembatu', 'tembek', 'tembekar', 'tembel', 'tembelang', 'tembelek', 'tembeliung', 'tembelok', 'tembera',
  'temberang', 'tembereng', 'temberih', 'tembesu', 'tembiang', 'tembikai', 'tembikar', 'tembilang', 'tembilar', 'tembis',
  'tembok', 'tembola', 'tembolok', 'tembong', 'tembosa', 'tembu', 'tembuku', 'tembung', 'tembuni', 'tembus',
  'tembusu', 'temeh', 'temen', 'temenggung', 'temenung', 'temesar', 'temetu', 'temiang', 'temiar', 'temilung',
  'temin', 'tempa', 'tempah', 'tempala', 'tempalak', 'tempang', 'tempap', 'temparas', 'tempat', 'tempaus',
  'tempawan', 'tempayak', 'tempayan', 'tempayung', 'tempe', 'tempek', 'tempel', 'tempelak', 'tempeleng', 'temperamen',
  'temperas', 'temperatur', 'temperau', 'tempiar', 'tempias', 'tempik', 'tempilai', 'tempinah', 'tempinis', 'tempo',
  'tempoh', 'tempok', 'tempolong', 'tempong', 'temporer', 'tempoyak', 'tempua', 'tempuh', 'tempui', 'tempuling',
  'tempunai', 'tempunik', 'tempur', 'tempuras', 'tempurung', 'tempuyung', 'temu', 'temucut', 'temukus', 'temukut',
  'temungkul', 'temuras', 'temurun', 'temut', 'tenaga', 'tenahak', 'tenak', 'tenam', 'tenang', 'tenar',
  'tenat', 'tenda', 'tendang', 'tendas', 'tendensi', 'tendensius', 'tender', 'tendinitis', 'tendon', 'tener',
  'teng', 'tengadah', 'tengah', 'tengak', 'tengalan', 'tengar', 'tengara', 'tengas', 'tengat', 'tengau',
  'tenggak', 'tenggala', 'tenggalung', 'tenggan', 'tenggang', 'tenggara', 'tenggat', 'tenggek', 'tenggelam', 'tengger',
  'tenggiling', 'tenggiri', 'tenggorok', 'tengguli', 'tenggulung', 'tengik', 'tengil', 'tengkalak', 'tengkalang', 'tengkaluk',
  'tengkam', 'tengkang', 'tengkap', 'tengkar', 'tengkarah', 'tengkarap', 'tengkaras', 'tengkawang', 'tengkek', 'tengkel',
  'tengker', 'tengkerong', 'tengking', 'tengkoh', 'tengkok', 'tengkolak', 'tengkolok', 'tengkong', 'tengkorak', 'tengku',
  'tengkujuh', 'tengkuk', 'tengkulak', 'tengkuluk', 'tengkurap', 'tengkuyung', 'tengok', 'tengteng', 'tengu', 'tenis',
  'tenjet', 'tenok', 'tenong', 'tenor', 'tensi', 'tensimeter', 'tentamen', 'tentang', 'tentara', 'tentatif',
  'tentawan', 'tenteng', 'tentera', 'tenteram', 'tentram', 'tentu', 'tenuk', 'tenun', 'tenung', 'teodolit',
  'teokrasi', 'teolog', 'teologi', 'teorema', 'teoretis', 'teori', 'teosofi', 'tepa', 'tepak', 'tepam',
  'tepas', 'tepat', 'tepeh', 'tepek', 'tepekur', 'teper', 'tepes', 'tepet', 'tepi', 'tepik',
  'tepinis', 'tepir', 'tepis', 'tepo', 'tepok', 'tepos', 'tepu', 'tepuk', 'tepung', 'tepur',
  'tepus', 'ter', 'tera', 'terada', 'terai', 'terajang', 'teraju', 'terak', 'terakota', 'teral',
  'terala', 'terali', 'teraling', 'teram', 'terambu', 'teran', 'teranas', 'terang', 'terap', 'terapa',
  'terapai', 'terapang', 'terapi', 'terapung', 'teras', 'terasi', 'teraso', 'teratai', 'teratak', 'teratu',
  'terau', 'teraweh', 'terban', 'terbang', 'terbis', 'terbit', 'terbium', 'terbul', 'terbut', 'teremal',
  'terempa', 'terendak', 'terentang', 'teres', 'teret', 'teretet', 'teri', 'teriak', 'teriba', 'terigu',
  'terik', 'terika', 'teriko', 'terima', 'terin', 'tering', 'teripang', 'teris', 'teriti', 'teritip',
  'terjal', 'terjang', 'terjeng', 'terjun', 'terka', 'terkam', 'terkap', 'terkul', 'terkup', 'terlak',
  'terlalu', 'terlampau', 'terlut', 'term', 'terma', 'termal', 'termasa', 'termenung', 'termin', 'terminal',
  'terminasi', 'terminologi', 'termit', 'termo', 'termometer', 'termos', 'termostat', 'terna', 'ternak', 'ternyata',
  'terobos', 'terok', 'teroka', 'teromol', 'terompa', 'terompah', 'terompet', 'terong', 'terongko', 'teropong',
  'teror', 'teroris', 'terorisme', 'terowongan', 'terpa', 'terpal', 'terpekur', 'terpentin', 'terpedo', 'teruna',
  'terung', 'terungku', 'teruntum', 'terup', 'terus', 'terusi', 'terwelu', 'tes', 'tesaurus', 'tesis',
  'tesmak', 'testa', 'testamen', 'tester', 'testikel', 'testimoni', 'testis', 'testosteron', 'teta', 'tetak',
  'tetal', 'tetampah', 'tetampan', 'tetamu', 'tetangga', 'tetanus', 'tetap', 'tetapi', 'tetar', 'tetas',
  'teteh', 'tetek', 'tetel', 'teter', 'teterapan', 'tetes', 'tetibar', 'tetirah', 'tetoron', 'tetra',
  'tetrahidrokannabinol', 'tetraploid', 'tetua', 'tetuang', 'tetuhu', 'tewas', 'teyan', 'tiada', 'tiaga', 'tiam',
  'tian', 'tiang', 'tiap', 'tiara', 'tiarap', 'tib', 'tiba', 'tiban', 'tibia', 'tidak',
  'tidur', 'tifa', 'tifus', 'tiga', 'tigas', 'tihul', 'tijak', 'tijaniah', 'tik', 'tika',
  'tikai', 'tikam', 'tikar', 'tikas', 'tike', 'tiket', 'tikim', 'tikpi', 'tikung', 'tikus',
  'tilak', 'tilam', 'tilan', 'tilang', 'tilap', 'tilas', 'tilawah', 'tilawatil', 'tilde', 'tile',
  'tilik', 'tilp', 'tim', 'tima', 'timah', 'timang', 'timba', 'timbal', 'timbang', 'timbau',
  'timbel', 'timbil', 'timbo', 'timbre', 'timbrung', 'timbuk', 'timbul', 'timbun', 'timbung', 'timburu',
  'timbus', 'timol', 'timpa', 'timpal', 'timpan', 'timpang', 'timpani', 'timpanum', 'timpas', 'timpe',
  'timpuh', 'timpuk', 'timpul', 'timpun', 'timpus', 'timu', 'timun', 'timur', 'timus', 'tin',
  'tina', 'tinak', 'tindak', 'tindan', 'tindas', 'tindawan', 'tindih', 'tindik', 'tindis', 'ting',
  'tingau', 'tinggal', 'tinggalung', 'tinggam', 'tinggi', 'tinggir', 'tinggung', 'tingi', 'tingkah', 'tingkal',
  'tingkalak', 'tingkap', 'tingkar', 'tingkarah', 'tingkarang', 'tingkarung', 'tingkas', 'tingkat', 'tingkeb', 'tingkeban',
  'tingkem', 'tingker', 'tingkih', 'tingkil', 'tingking', 'tingkis', 'tingkrang', 'tingkuh', 'tingkul', 'tingkur',
  'tingting', 'tingtong', 'tingtur', 'tingwe', 'tinja', 'tinjak', 'tinjau', 'tinju', 'tinta', 'tinting',
  'tintir', 'tip', 'tipak', 'tipar', 'tipe', 'tiper', 'tipes', 'tipi', 'tipikal', 'tipis',
  'tipografi', 'tipologi', 'tipu', 'tipus', 'tir', 'tirah', 'tirai', 'tirakat', 'tiram', 'tiran',
  'tirani', 'tiras', 'tirau', 'tiri', 'tiris', 'tirkah', 'tiroid', 'tiroiditis', 'tirta', 'tiru',
  'tirus', 'tis', 'tisik', 'tisu', 'titah', 'titan', 'titanium', 'titar', 'titel', 'titer',
  'titi', 'titih', 'titik', 'titimangsa', 'titinada', 'titip', 'titir', 'titis', 'titisara', 'titit',
  'tituler', 'tiung', 'tiup', 'tiwah', 'tiwikrama', 'tiwul', 'toapekong', 'toas', 'tobak', 'tobang',
  'tobat', 'toblos', 'toboh', 'tobralko', 'todak', 'todong', 'tofan', 'toga', 'togan', 'toge',
  'togel', 'togok', 'toh', 'tohok', 'tohor', 'tojeng', 'tojoh', 'tojok', 'tojor', 'tok',
  'tokak', 'tokcer', 'toke', 'tokek', 'token', 'toko', 'tokoh', 'tokok', 'tokong', 'toksik',
  'toksin', 'tol', 'tola', 'tolak', 'tolan', 'tolap', 'toleh', 'toleran', 'toleransi', 'tolok',
  'tolol', 'tolong', 'tom', 'toman', 'tomang', 'tomat', 'tombak', 'tombok', 'tombol', 'tombong',
  'tombru', 'tomong', 'tompel', 'ton', 'tonase', 'toncet', 'toncik', 'tonda', 'tonde', 'tondo',
  'tonem', 'tong', 'tonggak', 'tonggeng', 'tonggeret', 'tonggok', 'tonggong', 'tonggos', 'tongkah', 'tongkang',
  'tongkat', 'tongkeng', 'tongkol', 'tongkong', 'tongkor', 'tongkrong', 'tongol', 'tongong', 'tongpes', 'tongsan',
  'tongseng', 'tongset', 'tongsit', 'tongtong', 'tonik', 'tonikum', 'tonil', 'tonit', 'tonjok', 'tonjol',
  'tonsil', 'tonsilitis', 'tonton', 'tonus', 'top', 'topah', 'topan', 'topang', 'topas', 'topdal',
  'topek', 'topeng', 'topes', 'topi', 'topik', 'topografi', 'topong', 'toponimi', 'torak', 'toraks',
  'torani', 'toreh', 'torek', 'tores', 'torium', 'tornado', 'torne', 'toro', 'torpedo', 'torsi',
  'torso', 'tortor', 'torus', 'tos', 'tosan', 'toserba', 'total', 'totalisator', 'totalitas', 'totaliter',
  'totau', 'totem', 'totok', 'totol', 'towel', 'toya', 'toyoh', 'toyol', 'toyor', 'tra',
  'tradisi', 'tradisional', 'trafo', 'tragedi', 'tragik', 'tragis', 'tragus', 'trah', 'trailer', 'trakea',
  'trakeid', 'trakom', 'trakoma', 'traktasi', 'traktat', 'traktir', 'traktor', 'traktus', 'trama', 'trampil',
  'trampolin', 'trans', 'transaksi', 'transenden', 'transfer', 'transformasi', 'transfusi', 'transgenik', 'transisi', 'transistor',
  'transit', 'transitif', 'transito', 'translasi', 'transliterasi', 'transmigran', 'transmigrasi', 'transmisi', 'transparan', 'transpirasi',
  'transplantasi', 'transpor', 'transportasi', 'transposisi', 'trapesium', 'trapezoid', 'tras', 'trase', 'trauma', 'trave',
  'travel', 'trayek', 'trek', 'trema', 'trematoda', 'trembesi', 'tremer', 'tremor', 'tren', 'trendi',
  'trenggiling', 'trengginas', 'trenyuh', 'tresna', 'trewelu', 'tri', 'trias', 'triatlon', 'tribologi', 'tribrata',
  'tribulan', 'tribun', 'tribunal', 'tribune', 'trica', 'tridarma', 'trident', 'trienale', 'trifokus', 'trigemini',
  'trigliserida', 'trigonometri', 'trigraf', 'trik', 'triko', 'trikora', 'tril', 'trilipat', 'triliun', 'trilogi',
  'trilomba', 'trim', 'trimatra', 'trimurti', 'trinitas', 'trinitrotoluena', 'trio', 'triode', 'trip', 'tripartit',
  'tripe', 'triplang', 'tripleks', 'triplet', 'triplik', 'triploid', 'tripod', 'triprasetia', 'trips', 'triptofan',
  'trirangkai', 'trisep', 'trisula', 'triti', 'tritium', 'tritunggal', 'triumvirat', 'trivalen', 'trivia', 'triwindu',
  'triwulan', 'trofi', 'trofoblas', 'troika', 'trokanter', 'trokar', 'trokoid', 'trol', 'troli', 'trombin',
  'trombon', 'trombosis', 'trombosit', 'trombus', 'tromol', 'trompet', 'tropi', 'tropik', 'tropika', 'tropis',
  'tropisme', 'troposfer', 'tropus', 'trotoar', 'truf', 'truk', 'trusa', 'tsar', 'tsunami', 'tu',
  'tua', 'tuah', 'tuai', 'tuak', 'tual', 'tuala', 'tualang', 'tuam', 'tuan', 'tuang',
  'tuangku', 'tuanku', 'tuap', 'tuar', 'tuarang', 'tuas', 'tuat', 'tuba', 'tubagus', 'tuban',
  'tubi', 'tubin', 'tubir', 'tubruk', 'tubuh', 'tubul', 'tuding', 'tuduh', 'tudung', 'tufa',
  'tugal', 'tugar', 'tugas', 'tugu', 'tugur', 'tuha', 'tuhan', 'tuhfah', 'tuhmah', 'tuhu',
  'tui', 'tuil', 'tuit', 'tuja', 'tujah', 'tuju', 'tujuh', 'tujul', 'tuk', 'tuka',
  'tukak', 'tukal', 'tukam', 'tukang', 'tukar', 'tukas', 'tukik', 'tukil', 'tukmis', 'tukuk',
  'tukul', 'tukung', 'tukup', 'tulah', 'tulak', 'tulang', 'tular', 'tulat', 'tulen', 'tuli',
  'tulip', 'tulis', 'tulium', 'tulung', 'tulus', 'tum', 'tuma', 'tuman', 'tumang', 'tumbak',
  'tumbal', 'tumbalang', 'tumbang', 'tumbas', 'tumben', 'tumbu', 'tumbuh', 'tumbuk', 'tumbung', 'tumenggung',
  'tumis', 'tumit', 'tumor', 'tumpah', 'tumpak', 'tumpang', 'tumpas', 'tumpat', 'tumpeng', 'tumpes',
  'tumpil', 'tumpu', 'tumpuk', 'tumpul', 'tumpung', 'tumpur', 'tumu', 'tumus', 'tun', 'tuna',
  'tunaaksara', 'tunabusana', 'tunadaksa', 'tunaganda', 'tunagizi', 'tunagrahita', 'tunai', 'tunak', 'tunakarya', 'tunalaras',
  'tunam', 'tunanetra', 'tunang', 'tunarungu', 'tunas', 'tunasusila', 'tunawicara', 'tunawisma', 'tunda', 'tundan',
  'tundang', 'tundra', 'tunduk', 'tundun', 'tundung', 'tung', 'tungau', 'tunggak', 'tunggal', 'tungganai',
  'tunggang', 'tunggik', 'tungging', 'tunggit', 'tunggo', 'tunggu', 'tunggul', 'tungguling', 'tungkai', 'tungkak',
  'tungkal', 'tungkap', 'tungkas', 'tungkat', 'tungku', 'tungkul', 'tungkup', 'tungkus', 'tungro', 'tungsten',
  'tunjung', 'tunjuk', 'tunjang', 'tunjam', 'tunjal', 'tunjak', 'tunjul', 'tunjung', 'tuntas', 'tuntun',
  'tuntung', 'tuntut', 'tunu', 'tup', 'tupai', 'tupiks', 'tura', 'turak', 'turang', 'turap',
  'turas', 'turba', 'turban', 'turbin', 'turbo', 'turbulensi', 'turf', 'turgor', 'turi', 'turin',
  'turing', 'turis', 'turisme', 'turkuois', 'turnamen', 'turne', 'turnoi', 'tursi', 'turu', 'turun',
  'turus', 'turut', 'tus', 'tuslah', 'tusuk', 'tut', 'tuter', 'tuti', 'tutor', 'tutorial',
  'tuts', 'tutu', 'tutuh', 'tutuk', 'tutul', 'tutup', 'tutur', 'tutus', 'tuyuk', 'tuyul',
  // U
  'uak', 'uan', 'uang', 'uap', 'uar', 'uba', 'ubah', 'ubal', 'uban', 'ubang',
  'ubar', 'ubat', 'ubel', 'uber', 'ubi', 'ubin', 'ubit', 'ubub', 'ubudiah', 'ubun',
  'ubung', 'ubur', 'ucap', 'ucek', 'ucis', 'ucok', 'ucu', 'ucus', 'uda', 'udah',
  'udak', 'udam', 'udang', 'udani', 'udap', 'udar', 'udara', 'udek', 'udel', 'udeng',
  'udet', 'udi', 'udik', 'udim', 'udo', 'uduh', 'uduk', 'udur', 'udut', 'ufuk',
  'ugahari', 'ugal', 'ugem', 'ugeran', 'ugut', 'uik', 'uir', 'uis', 'uit', 'uja',
  'ujana', 'ujang', 'ujar', 'uji', 'ujub', 'ujud', 'ujul', 'ujung', 'ujur', 'ukas',
  'ukel', 'ukhti', 'ukik', 'ukir', 'uktab', 'ukulele', 'ukup', 'ukur', 'ulah', 'ulak',
  'ulam', 'ulama', 'ulan', 'ulang', 'ulap', 'ular', 'ulas', 'ulat', 'ulek', 'ulem',
  'ulen', 'uler', 'ules', 'ulet', 'uli', 'ulik', 'ulin', 'uling', 'ulir', 'ulit',
  'ulna', 'ulok', 'ulon', 'ulos', 'ultra', 'ultraviolet', 'ulu', 'ulung', 'ulup', 'ulur',
  'um', 'uma', 'umak', 'uman', 'umang', 'umara', 'umat', 'umbai', 'umbalan', 'umban',
  'umbang', 'umbar', 'umbara', 'umbi', 'umbin', 'umbisi', 'umbo', 'umbra', 'umbuk', 'umbul',
  'umbun', 'umbur', 'umbut', 'umi', 'umlah', 'ummi', 'umpak', 'umpama', 'umpan', 'umpat',
  'umpet', 'umpil', 'umpuk', 'umpun', 'umrah', 'umrat', 'umuk', 'umum', 'umur', 'unai',
  'unak', 'unam', 'uncang', 'uncit', 'uncue', 'uncui', 'unda', 'undak', 'undan', 'undang',
  'undi', 'unduh', 'unduk', 'undung', 'undur', 'unek', 'ungah', 'ungam', 'ungar', 'unggal',
  'unggang', 'unggas', 'unggat', 'unggis', 'unggit', 'unggul', 'unggun', 'unggut', 'ungka', 'ungkai',
  'ungkak', 'ungkal', 'ungkang', 'ungkap', 'ungkat', 'ungkil', 'ungkir', 'ungkit', 'ungkul', 'ungkur',
  'ungsi', 'ungti', 'ungu', 'uni', 'uniat', 'unifikasi', 'uniform', 'unik', 'unilateral', 'unilinear',
  'union', 'uniseks', 'uniseluler', 'unit', 'unitaris', 'universal', 'universitas', 'universum', 'unjam', 'unjuk',
  'unjun', 'unjung', 'unjur', 'unjut', 'unsur', 'unsuri', 'unta', 'untai', 'untal', 'untang',
  'until', 'unting', 'untir', 'untuk', 'untun', 'untung', 'untut', 'unun', 'unus', 'unyai',
  'upa', 'upaboga', 'upacara', 'upaduta', 'upah', 'upak', 'upakara', 'upam', 'upan', 'upas',
  'upau', 'upaweda', 'upaya', 'upet', 'upeti', 'upih', 'upik', 'upil', 'uplik', 'ura',
  'urah', 'urai', 'urak', 'urakus', 'urang', 'uranium', 'uranus', 'urap', 'uras', 'urat',
  'urban', 'urbanisasi', 'urdu', 'urea', 'uremia', 'ureter', 'uretra', 'urgen', 'urgensi', 'uri',
  'urian', 'uribang', 'urik', 'urin', 'urinal', 'urine', 'uring', 'urip', 'uris', 'urit',
  'urita', 'urna', 'urologi', 'uruk', 'urun', 'urung', 'urup', 'urus', 'urut', 'usada',
  'usah', 'usaha', 'usai', 'usak', 'usam', 'usang', 'usap', 'usar', 'usat', 'usawa',
  'usia', 'usik', 'usil', 'usir', 'uskup', 'ustad', 'ustaz', 'ustazah', 'usuk', 'usul',
  'usung', 'usur', 'usus', 'usut', 'utak', 'utama', 'utan', 'utang', 'utar', 'utara',
  'utik', 'utilitas', 'utopia', 'utopis', 'utrikel', 'utuh', 'utus', 'uvula', 'uyel', 'uyuh',
  'uyung', 'uzlah', 'uzur',
  // V
  'vagina', 'vak', 'vakansi', 'vakbon', 'vaksin', 'vaksinasi', 'vakuola', 'vakum', 'valen', 'valensi',
  'valentin', 'valet', 'valid', 'validasi', 'validitas', 'valis', 'valium', 'valuta', 'vampir', 'vanadium',
  'vandal', 'vandalisme', 'vandel', 'vanila', 'vanili', 'varia', 'variabel', 'varian', 'variasi', 'varietas',
  'varikokel', 'varises', 'vas', 'vasal', 'vasektomi', 'vaselin', 'vaskular', 'vaskulum', 'vat', 'vau',
  'vegan', 'vegetar', 'vegetarian', 'vegetasi', 'vegetatif', 'vektor', 'velar', 'velarisasi', 'velodrom', 'velositas',
  'velum', 'vena', 'vendor', 'venial', 'ventilasi', 'ventilator', 'ventrikel', 'venus', 'verba', 'verbal',
  'verbalisasi', 'verbalisme', 'verban', 'verboden', 'verdigris', 'verifikasi', 'verikokel', 'vermiseli', 'vermut', 'verniks',
  'vernis', 'versi', 'verso', 'versus', 'vertebra', 'vertebrata', 'vertigo', 'vertikal', 'verzet', 'vesika',
  'vespa', 'veste', 'vestibula', 'vestibule', 'vestibulum', 'vet', 'veter', 'veteran', 'veteriner', 'vetiver',
  'veto', 'vetsin', 'via', 'viaduk', 'vial', 'vibra', 'vibran', 'vibrasi', 'vibrator', 'vibrio',
  'vida', 'video', 'vidio', 'vigia', 'vigili', 'vignet', 'vikariat', 'vikaris', 'viktimologi', 'vila',
  'vili', 'vina', 'vinet', 'vinil', 'vinyet', 'viola', 'violet', 'violin', 'violinis', 'violis',
  'violonsel', 'viper', 'virago', 'viral', 'virga', 'virgin', 'virgo', 'virilitas', 'virion', 'virologi',
  'virtual', 'virtuoso', 'virulen', 'virus', 'visa', 'visera', 'visi', 'visibel', 'visibilitas', 'visioner',
  'visitasi', 'visite', 'visiting', 'viskometer', 'viskositas', 'vista', 'visual', 'visualisasi', 'visum', 'visus',
  'vital', 'vitalitas', 'vitamin', 'vitiligo', 'vitrifikasi', 'vitriol', 'viva', 'vivarium', 'vivipar', 'viviseksi',
  'vla', 'vodka', 'vog', 'vokal', 'vokalia', 'vokalis', 'vokalisasi', 'vokatif', 'vokoid', 'vol',
  'voli', 'volkan', 'volkanik', 'volkanologi', 'volt', 'volta', 'voltase', 'voltmeter', 'volume', 'volumeter',
  'volunter', 'vomer', 'vonis', 'vopo', 'vorteks', 'vota', 'vote', 'voting', 'votum', 'vulgar',
  'vulkan', 'vulkanik', 'vulkanisasi', 'vulkanis', 'vulkanologi', 'vulva',
  // W
  'waad', 'waadah', 'wabah', 'wabakdu', 'wabarakatuh', 'wacana', 'wadah', 'wadak', 'wadal', 'wadam',
  'wadar', 'wadas', 'wadat', 'wader', 'wadi', 'waduh', 'waduk', 'wadun', 'wadung', 'wafa',
  'wafak', 'wafat', 'wafer', 'wafir', 'waga', 'wage', 'wagin', 'wagon', 'wah', 'wahadah',
  'wahadiah', 'wahai', 'waham', 'wahana', 'wahdah', 'wahdaniah', 'wahdat', 'wahi', 'wahib', 'wahid',
  'wahon', 'wahyu', 'wai', 'waid', 'waiduri', 'wail', 'waima', 'wain', 'waisak', 'waisya',
  'waj', 'waja', 'wajah', 'wajan', 'wajar', 'wajib', 'wajik', 'wajit', 'wak', 'waka',
  'wakaf', 'wakil', 'waktu', 'wakun', 'wal', 'wala', 'walad', 'walah', 'walak', 'walakin',
  'walang', 'walat', 'walau', 'walaupun', 'waleh', 'walet', 'wali', 'walik', 'walimah', 'walimana',
  'waliullah', 'walkie', 'wallahi', 'wallahualam', 'walmana', 'waloh', 'wals', 'waluh', 'wamil', 'wampum',
  'wan', 'wana', 'wanara', 'wanda', 'wandu', 'wang', 'wangi', 'wangkang', 'wangsa', 'wangsalan',
  'wangsit', 'wani', 'wanita', 'wanoja', 'wanti', 'wantilan', 'wanyi', 'wapa', 'wapat', 'waqaf',
  'waqi', 'war', 'wara', 'warak', 'warakawuri', 'waralaba', 'warang', 'warangan', 'waras', 'warasah',
  'warawiri', 'wardi', 'wareg', 'wareh', 'waren', 'warga', 'wari', 'waria', 'warid', 'warik',
  'waring', 'waringin', 'waris', 'warkah', 'warkat', 'warna', 'warok', 'warsa', 'warta', 'wartawan',
  'waru', 'waruga', 'warung', 'was', 'wasak', 'wasal', 'wasalam', 'wasangka', 'wasi', 'wasiat',
  'wasilah', 'wasilat', 'wasir', 'wasit', 'wasitah', 'waslah', 'waspada', 'wassalam', 'waswas', 'wat',
  'wata', 'watak', 'watan', 'watang', 'watas', 'watase', 'water', 'watermantel', 'waterpas', 'waterpruf',
  'wati', 'watman', 'waton', 'watt', 'wau', 'wawa', 'wawan', 'wawancara', 'wawang', 'wawas',
  'wayang', 'wayuh', 'wazir', 'wedam', 'wedana', 'wedang', 'wedani', 'wedar', 'weda', 'wedel',
  'weduk', 'wedus', 'wegan', 'weh', 'wejang', 'wekel', 'weker', 'welas', 'welasan', 'welat',
  'weling', 'welirang', 'welit', 'welut', 'wenang', 'wenda', 'wening', 'werak', 'werda', 'werdatama',
  'werek', 'wereng', 'werit', 'werst', 'wesel', 'wesi', 'westren', 'wetan', 'weton', 'wewangian',
  'wewenang', 'wibawa', 'wicara', 'widara', 'widi', 'widoro', 'widuri', 'widyaiswara', 'widyawisata', 'wig',
  'wigata', 'wih', 'wihara', 'wija', 'wijaya', 'wijayakusuma', 'wijen', 'wiji', 'wijik', 'wijil',
  'wikalat', 'wiku', 'wiladah', 'wilang', 'wilayah', 'wilis', 'wilmana', 'wimana', 'wimba', 'win',
  'winaya', 'windu', 'wing', 'wingit', 'winglet', 'wira', 'wiracarita', 'wiraga', 'wirama', 'wirang',
  'wiraniaga', 'wirasa', 'wirasuara', 'wiraswasta', 'wirausaha', 'wirawan', 'wirid', 'wiron', 'wiru', 'wisal',
  'wisata', 'wisatawan', 'wisaya', 'wisesa', 'wisik', 'wiski', 'wisma', 'wisnu', 'wisuda', 'wisudawan',
  'wit', 'witir', 'wiwaha', 'wiweka', 'wiyaga', 'wiyata', 'wreda', 'wredatama', 'wudu', 'wuduh',
  'wuduk', 'wuh', 'wujud', 'wuker', 'wukuf', 'wulan', 'wulang', 'wulung', 'wungkal', 'wungon',
  'wungu', 'wutuh', 'wuwung',
  // X
  'xantat', 'xantena', 'xantofil', 'xenia', 'xenofilia', 'xenofobia', 'xenoglosia', 'xenograf', 'xenokristal', 'xenolit',
  'xenomania', 'xenon', 'xero', 'xerofili', 'xerofit', 'xeroftalmia', 'xerografi', 'xerosis', 'xifoid', 'xilan',
  'xilem', 'xilena', 'xilofag', 'xilofon', 'xilografi', 'xilol', 'xilologi', 'xilosa',
  // Y
  'ya', 'yab', 'yad', 'yagut', 'yah', 'yahud', 'yahudi', 'yahut', 'yahwe', 'yais',
  'yaitu', 'yakin', 'yakis', 'yakjuj', 'yakni', 'yaksa', 'yakun', 'yakut', 'yalah', 'yamtuan',
  'yang', 'yantra', 'yap', 'yard', 'yasan', 'yasin', 'yasti', 'yatim', 'yaum', 'yaumudin',
  'yaumulakhir', 'yaumulhisab', 'yaumulkiamah', 'yaumulmahsyar', 'yayasan', 'yayi', 'yayu', 'yel', 'yen', 'yeyuno',
  'yodium', 'yoga', 'yogi', 'yogurt', 'yojana', 'yok', 'yokal', 'yokel', 'yoni', 'yore',
  'yos', 'yosong', 'yotta', 'yoyo', 'yowana', 'yu', 'yuan', 'yubileum', 'yuda', 'yudikatif',
  'yudisium', 'yudo', 'yuga', 'yugo', 'yuk', 'yunda', 'yunior', 'yunta', 'yup', 'yura',
  'yuri', 'yuris', 'yurisdiksi', 'yurisprudensi', 'yuridis', 'yurt', 'yusta', 'yustisi', 'yute', 'yutrium',
  'yuvenil', 'yuwana', 'yuyitsu', 'yuyu',
  // Z
  'zabad', 'zabah', 'zabaniah', 'zabarjad', 'zabib', 'zabur', 'zadah', 'zahid', 'zahir', 'zaitun',
  'zakar', 'zakat', 'zakiah', 'zakum', 'zal', 'zalim', 'zalir', 'zaman', 'zamin', 'zamindar',
  'zamrud', 'zamzam', 'zan', 'zanggi', 'zantara', 'zarafah', 'zarah', 'zariah', 'zariat', 'zat',
  'zatua', 'zawal', 'zayin', 'zebra', 'zebu', 'zeker', 'zelot', 'zen', 'zend', 'zendeling',
  'zenit', 'zeolit', 'zepelin', 'zero', 'zet', 'zeta', 'ziadah', 'ziarah', 'ziarat', 'zib',
  'zidon', 'zigot', 'zikir', 'zil', 'zilah', 'zillullah', 'zimi', 'zina', 'zinah', 'zindik',
  'zingiber', 'zink', 'zinkografi', 'zion', 'zionis', 'zionisme', 'zirafah', 'zirah', 'zirkon', 'zirkonia',
  'zirkonium', 'zirnikh', 'ziter', 'zodiak', 'zoetrop', 'zohal', 'zohrah', 'zohrat', 'zona', 'zonasi',
  'zone', 'zoo', 'zoofit', 'zoofobia', 'zoogeografi', 'zoologi', 'zoom', 'zoonosis', 'zooplankton', 'zoster',
  'zuama', 'zubur', 'zuhud', 'zuhur', 'zukam', 'zulfikar', 'zulhijah', 'zulkaidah', 'zulmat', 'zulu',
  'zumba', 'zurafah', 'zuriah', 'zuriat',
];

const DICTIONARY_SET = new Set<string>(INDONESIAN_WORD_BANK);

const FRIENDLY_STARTER_WORDS: readonly string[] = [
  'apel',
  'makan',
  'buku',
  'kucing',
  'pulau',
  'bunga',
  'hujan',
  'pantai',
  'kopi',
  'roti',
  'awan',
  'bulan',
  'cinta',
  'daun',
  'elang',
  'gajah',
  'jalan',
  'kapal',
  'lampu',
  'madu',
  'nanas',
  'ombak',
  'pintu',
  'rumah',
  'sawah',
  'taman',
  'udara',
  'warna',
];

export function normalizeSambungWord(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z]+$/g, '');
}

export function getRequiredPrefix(
  word: string,
  chainMode: SambungKataChainMode,
): string {
  const clean = normalizeSambungWord(word);
  if (chainMode === '2huruf') {
    return clean.slice(-2);
  }
  return clean.slice(-1);
}

export function isInLocalDictionary(word: string): boolean {
  return DICTIONARY_SET.has(normalizeSambungWord(word));
}

/**
 * Phonotactic heuristic for Indonesian words used as a fallback when AI is
 * unavailable or in 'santai' mode. Rejects obvious gibberish like "zzzz",
 * "bcdfg", or "qqqq".
 */
export function isPlausibleIndonesianWord(word: string): boolean {
  const clean = normalizeSambungWord(word);
  if (!/^[a-z]+$/.test(clean) || clean.length < 2) return false;
  if (DICTIONARY_SET.has(clean)) return true;

  // Must contain at least one vowel
  if (!/[aiueo]/.test(clean)) return false;

  // No 3 identical characters in a row
  if (/(.)\1\1/.test(clean)) return false;

  // Collapse valid Indonesian consonant digraphs before checking consonant clusters
  const collapsed = clean
    .replace(/ng/g, 'N')
    .replace(/ny/g, 'Y')
    .replace(/sy/g, 'S')
    .replace(/kh/g, 'K');

  // Reject 4+ consecutive consonants (after digraph collapse)
  if (/[^aiueo]{4,}/i.test(collapsed)) return false;

  // Reject 4+ consecutive vowels
  if (/[aiueo]{4,}/i.test(clean)) return false;

  return true;
}

export function pickStarterWord(
  chainMode: SambungKataChainMode,
  usedWords: readonly string[] = [],
  rng: () => number = Math.random,
): string {
  const usedSet = new Set(usedWords);
  const candidates = FRIENDLY_STARTER_WORDS.filter((w) => {
    if (usedSet.has(w)) return false;
    const prefix = getRequiredPrefix(w, chainMode);
    // Ensure at least 3 continuation words exist in local dictionary
    let count = 0;
    for (const candidate of INDONESIAN_WORD_BANK) {
      if (
        !usedSet.has(candidate) &&
        candidate !== w &&
        candidate.startsWith(prefix) &&
        candidate.length >= 3
      ) {
        count += 1;
        if (count >= 3) return true;
      }
    }
    return false;
  });

  if (candidates.length > 0) {
    return candidates[Math.floor(rng() * candidates.length)];
  }
  const fallback = FRIENDLY_STARTER_WORDS.filter((w) => !usedSet.has(w));
  if (fallback.length > 0) {
    return fallback[Math.floor(rng() * fallback.length)];
  }
  return 'apel';
}

export function getAlivePlayers(
  session: SambungKataSession,
): SambungKataPlayer[] {
  return session.players.filter((p) => p.alive);
}

export function getCurrentPlayer(
  session: SambungKataSession,
): SambungKataPlayer | undefined {
  const current = session.players[session.turnIndex];
  if (current?.alive) return current;
  return session.players.find((p) => p.alive);
}

function findNextAliveIndex(
  players: readonly SambungKataPlayer[],
  fromIndex: number,
): number {
  const total = players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromIndex + offset) % total;
    if (players[idx]?.alive) {
      return idx;
    }
  }
  return fromIndex;
}

export function createSambungKataLobby(
  chatJid: string,
  hostJid: string,
  hostName: string,
  now = Date.now(),
  initialRules?: Partial<SambungKataRules>,
): SambungKataSession {
  const rules = getEffectiveSambungKataRules(initialRules);
  return {
    chatJid,
    hostJid,
    phase: 'LOBBY',
    players: [
      {
        jid: hostJid,
        name: hostName,
        isBot: false,
        lives: rules.lives,
        maxLives: rules.lives,
        alive: true,
        score: 0,
        wordsCount: 0,
      },
    ],
    turnIndex: 0,
    currentWord: '',
    requiredPrefix: '',
    usedWords: [],
    history: [],
    consecutiveFailures: 0,
    turnNumber: 0,
    rules,
    createdAt: now,
    updatedAt: now,
    isProcessing: false,
  };
}

export function joinSambungKataLobby(
  session: SambungKataSession,
  jid: string,
  name: string,
  isBot = false,
  now = Date.now(),
): SambungKataSession {
  if (session.phase !== 'LOBBY') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }
  if (session.players.some((p) => p.jid === jid)) {
    throw new SambungKataEngineError('ALREADY_JOINED');
  }
  if (session.players.length >= SK_MAX_PLAYERS) {
    throw new SambungKataEngineError('ROOM_FULL');
  }

  return {
    ...session,
    players: [
      ...session.players,
      {
        jid,
        name,
        isBot,
        lives: session.rules.lives,
        maxLives: session.rules.lives,
        alive: true,
        score: 0,
        wordsCount: 0,
      },
    ],
    updatedAt: now,
  };
}

export function leaveSambungKataLobby(
  session: SambungKataSession,
  jid: string,
  now = Date.now(),
): { session: SambungKataSession; dissolved: boolean } {
  if (session.phase !== 'LOBBY') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }
  if (!session.players.some((p) => p.jid === jid)) {
    throw new SambungKataEngineError('PLAYER_NOT_FOUND');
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

export function addSambungKataBots(
  session: SambungKataSession,
  count: number,
  now = Date.now(),
): { session: SambungKataSession; addedNames: string[] } {
  if (session.phase !== 'LOBBY') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }

  let current = session;
  const addedNames: string[] = [];
  const usedNames = new Set(session.players.map((p) => p.name));

  for (let i = 0; i < count; i++) {
    if (current.players.length >= SK_MAX_PLAYERS) break;
    const baseName =
      BOT_NAMES.find((n) => !usedNames.has(n)) ??
      `Bot Kata ${current.players.length + 1}`;
    usedNames.add(baseName);
    const botNum =
      current.players.filter((p) => p.isBot).length + 1 + addedNames.length;
    const botJid = `${BOT_JID_PREFIX}sk_${botNum}_${now % 10000}`;
    current = joinSambungKataLobby(current, botJid, baseName, true, now);
    addedNames.push(baseName);
  }

  return { session: current, addedNames };
}

export function removeSambungKataBot(
  session: SambungKataSession,
  now = Date.now(),
): { session: SambungKataSession; removedName?: string } {
  if (session.phase !== 'LOBBY') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }

  const botIndex = [...session.players]
    .reverse()
    .findIndex((p) => p.isBot);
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

export function startSambungKataGame(
  session: SambungKataSession,
  rng: () => number = Math.random,
  now = Date.now(),
): SambungKataSession {
  if (session.phase !== 'LOBBY') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }
  if (session.players.length < SK_MIN_PLAYERS) {
    throw new SambungKataEngineError('NOT_ENOUGH_PLAYERS');
  }

  const rules = getEffectiveSambungKataRules(session);
  const shuffledPlayers = shuffleArray(session.players, rng).map((p) => ({
    ...p,
    lives: rules.lives,
    maxLives: rules.lives,
    alive: true,
    score: 0,
    wordsCount: 0,
  }));

  const starterWord = pickStarterWord(rules.chainMode, [], rng);
  const requiredPrefix = getRequiredPrefix(starterWord, rules.chainMode);

  return {
    ...session,
    phase: 'PLAYING',
    players: shuffledPlayers,
    turnIndex: 0,
    currentWord: starterWord,
    requiredPrefix,
    usedWords: [starterWord],
    history: [
      {
        word: starterWord,
        playerName: 'Bot Pembuka',
        points: 0,
      },
    ],
    consecutiveFailures: 0,
    turnNumber: 1,
    rules,
    winnerJid: undefined,
    updatedAt: now,
  };
}

export type WordPrecheckResult =
  | { ok: true; normalizedWord: string; needsAiValidation: boolean }
  | {
      ok: false;
      reason:
        | 'NOT_YOUR_TURN'
        | 'PLAYER_ELIMINATED'
        | 'INVALID_FORMAT'
        | 'TOO_SHORT'
        | 'WRONG_PREFIX'
        | 'ALREADY_USED'
        | 'NOT_PLAUSIBLE';
    };

/**
 * Pure synchronous pre-validation before any optional AI dictionary check.
 */
export function precheckSambungWord(
  session: SambungKataSession,
  playerJid: string,
  rawWord: string,
): WordPrecheckResult {
  if (session.phase !== 'PLAYING') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }

  const player = session.players.find((p) => p.jid === playerJid);
  if (!player || !player.alive) {
    return { ok: false, reason: 'PLAYER_ELIMINATED' };
  }

  const current = getCurrentPlayer(session);
  if (!current || current.jid !== playerJid) {
    return { ok: false, reason: 'NOT_YOUR_TURN' };
  }

  const trimmed = rawWord.trim();
  if (!/^[a-zA-Z]+$/.test(trimmed)) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }

  const word = trimmed.toLowerCase();
  if (word.length < session.rules.minWordLength) {
    return { ok: false, reason: 'TOO_SHORT' };
  }

  if (!word.startsWith(session.requiredPrefix)) {
    return { ok: false, reason: 'WRONG_PREFIX' };
  }

  if (session.usedWords.includes(word)) {
    return { ok: false, reason: 'ALREADY_USED' };
  }

  if (session.rules.validation === 'santai') {
    if (!isPlausibleIndonesianWord(word)) {
      return { ok: false, reason: 'NOT_PLAUSIBLE' };
    }
    return { ok: true, normalizedWord: word, needsAiValidation: false };
  }

  if (isInLocalDictionary(word)) {
    return { ok: true, normalizedWord: word, needsAiValidation: false };
  }

  return { ok: true, normalizedWord: word, needsAiValidation: true };
}

export function applyValidSambungWord(
  session: SambungKataSession,
  playerJid: string,
  word: string,
  now = Date.now(),
): { session: SambungKataSession; pointsAwarded: number; player: SambungKataPlayer } {
  if (session.phase !== 'PLAYING') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }
  const current = getCurrentPlayer(session);
  if (!current || current.jid !== playerJid) {
    throw new SambungKataEngineError('NOT_YOUR_TURN');
  }

  const cleanWord = normalizeSambungWord(word);
  const pointsAwarded =
    SK_BASE_POINTS +
    (cleanWord.length >= SK_LONG_WORD_THRESHOLD ? SK_LONG_WORD_BONUS : 0);

  const updatedPlayers = session.players.map((p) =>
    p.jid === playerJid
      ? {
          ...p,
          score: p.score + pointsAwarded,
          wordsCount: p.wordsCount + 1,
        }
      : p,
  );
  const updatedPlayer = updatedPlayers.find((p) => p.jid === playerJid)!;
  const nextTurnIndex = findNextAliveIndex(updatedPlayers, session.turnIndex);
  const nextRequiredPrefix = getRequiredPrefix(
    cleanWord,
    session.rules.chainMode,
  );

  const nextSession: SambungKataSession = {
    ...session,
    players: updatedPlayers,
    turnIndex: nextTurnIndex,
    currentWord: cleanWord,
    requiredPrefix: nextRequiredPrefix,
    usedWords: [...session.usedWords, cleanWord],
    history: [
      ...session.history,
      {
        word: cleanWord,
        playerJid,
        playerName: updatedPlayer.name,
        points: pointsAwarded,
      },
    ],
    consecutiveFailures: 0,
    turnNumber: session.turnNumber + 1,
    updatedAt: now,
  };

  return { session: nextSession, pointsAwarded, player: updatedPlayer };
}

export interface TurnFailureOutcome {
  session: SambungKataSession;
  failedPlayer: SambungKataPlayer;
  eliminated: boolean;
  finished: boolean;
  winner?: SambungKataPlayer;
  resetWord?: string;
}

/**
 * Applies a turn failure (timeout or bot stuck): decrements life, eliminates if 0,
 * declares winner if only 1 player remains, and rotates starter word on dead-end prefixes.
 */
export function applySambungTurnFailure(
  session: SambungKataSession,
  rng: () => number = Math.random,
  now = Date.now(),
): TurnFailureOutcome {
  if (session.phase !== 'PLAYING') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }

  const current = getCurrentPlayer(session);
  if (!current) {
    throw new SambungKataEngineError('PLAYER_NOT_FOUND');
  }

  const remainingLives = Math.max(0, current.lives - 1);
  const eliminated = remainingLives === 0;

  let updatedPlayers = session.players.map((p) =>
    p.jid === current.jid
      ? {
          ...p,
          lives: remainingLives,
          alive: !eliminated,
        }
      : p,
  );
  const failedPlayer = updatedPlayers.find((p) => p.jid === current.jid)!;

  const alive = updatedPlayers.filter((p) => p.alive);
  if (alive.length <= 1) {
    const winner = alive[0];
    if (winner) {
      updatedPlayers = updatedPlayers.map((p) =>
        p.jid === winner.jid ? { ...p, score: p.score + SK_WINNER_BONUS } : p,
      );
    }
    const finalWinner = winner
      ? updatedPlayers.find((p) => p.jid === winner.jid)
      : undefined;

    return {
      session: {
        ...session,
        phase: 'FINISHED',
        players: updatedPlayers,
        winnerJid: finalWinner?.jid,
        updatedAt: now,
      },
      failedPlayer,
      eliminated,
      finished: true,
      winner: finalWinner,
    };
  }

  const nextFailures = session.consecutiveFailures + 1;
  let currentWord = session.currentWord;
  let requiredPrefix = session.requiredPrefix;
  let usedWords = session.usedWords;
  let consecutiveFailures = nextFailures;
  let resetWord: string | undefined;

  if (nextFailures >= SK_MAX_CONSECUTIVE_FAILURES_BEFORE_RESET) {
    resetWord = pickStarterWord(session.rules.chainMode, session.usedWords, rng);
    currentWord = resetWord;
    requiredPrefix = getRequiredPrefix(resetWord, session.rules.chainMode);
    usedWords = [...session.usedWords, resetWord];
    consecutiveFailures = 0;
  }

  const nextTurnIndex = findNextAliveIndex(updatedPlayers, session.turnIndex);

  return {
    session: {
      ...session,
      players: updatedPlayers,
      turnIndex: nextTurnIndex,
      currentWord,
      requiredPrefix,
      usedWords,
      consecutiveFailures,
      turnNumber: session.turnNumber + 1,
      updatedAt: now,
    },
    failedPlayer,
    eliminated,
    finished: false,
    resetWord,
  };
}

export function surrenderSambungKataPlayer(
  session: SambungKataSession,
  playerJid: string,
  now = Date.now(),
): {
  session: SambungKataSession;
  player: SambungKataPlayer;
  wasCurrentTurn: boolean;
  finished: boolean;
  winner?: SambungKataPlayer;
} {
  if (session.phase !== 'PLAYING') {
    throw new SambungKataEngineError('INVALID_PHASE');
  }
  const target = session.players.find((p) => p.jid === playerJid && p.alive);
  if (!target) {
    throw new SambungKataEngineError('PLAYER_NOT_FOUND');
  }

  const current = getCurrentPlayer(session);
  const wasCurrentTurn = current?.jid === playerJid;

  let updatedPlayers = session.players.map((p) =>
    p.jid === playerJid ? { ...p, lives: 0, alive: false } : p,
  );
  const alive = updatedPlayers.filter((p) => p.alive);

  if (alive.length <= 1) {
    const winner = alive[0];
    if (winner) {
      updatedPlayers = updatedPlayers.map((p) =>
        p.jid === winner.jid ? { ...p, score: p.score + SK_WINNER_BONUS } : p,
      );
    }
    const finalWinner = winner
      ? updatedPlayers.find((p) => p.jid === winner.jid)
      : undefined;

    return {
      session: {
        ...session,
        phase: 'FINISHED',
        players: updatedPlayers,
        winnerJid: finalWinner?.jid,
        updatedAt: now,
      },
      player: { ...target, lives: 0, alive: false },
      wasCurrentTurn,
      finished: true,
      winner: finalWinner,
    };
  }

  const nextTurnIndex = wasCurrentTurn
    ? findNextAliveIndex(updatedPlayers, session.turnIndex)
    : session.turnIndex;

  return {
    session: {
      ...session,
      players: updatedPlayers,
      turnIndex: nextTurnIndex,
      turnNumber: wasCurrentTurn ? session.turnNumber + 1 : session.turnNumber,
      updatedAt: now,
    },
    player: { ...target, lives: 0, alive: false },
    wasCurrentTurn,
    finished: false,
  };
}

/**
 * Picks a valid unused Indonesian word from the local dictionary for Bot AI.
 */
export function pickLocalBotWord(
  session: SambungKataSession,
  rng: () => number = Math.random,
): string | null {
  const usedSet = new Set(session.usedWords);
  const candidates = INDONESIAN_WORD_BANK.filter(
    (w) =>
      w.length >= session.rules.minWordLength &&
      w.startsWith(session.requiredPrefix) &&
      !usedSet.has(w),
  );
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}

export function getSambungKataStandings(
  session: SambungKataSession,
): SambungKataPlayer[] {
  return [...session.players].sort((a, b) => {
    const aWinner = a.jid === session.winnerJid ? 1 : 0;
    const bWinner = b.jid === session.winnerJid ? 1 : 0;
    if (aWinner !== bWinner) return bWinner - aWinner;
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return b.wordsCount - a.wordsCount;
  });
}
