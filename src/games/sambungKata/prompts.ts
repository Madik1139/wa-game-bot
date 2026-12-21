import { parseJsonObject } from '../../core/utils.js';
import { normalizeSambungWord } from './engine.js';

export const SAMBUNG_KATA_VALIDATE_SYSTEM_INSTRUCTION = [
  'Kamu adalah juri kamus untuk permainan Sambung Kata Bahasa Indonesia.',
  'Tentukan apakah satu kata yang diberikan adalah kata Bahasa Indonesia yang valid (kata baku KBBI, kata berimbuhan umum, atau kata serapan/umum yang lazim dipakai di Indonesia; tolak huruf acak/gibberish, singkatan tidak resmi, atau kata bahasa asing murni yang tidak lazim di Indonesia).',
  'Balas HANYA dengan 1 objek JSON valid tanpa code fence atau teks tambahan: {"valid":true|false,"reason":"alasan sangat singkat maksimal 8 kata"}.',
].join(' ');

export const SAMBUNG_KATA_BOT_SYSTEM_INSTRUCTION = [
  'Kamu adalah pemain Bot AI dalam game Sambung Kata Bahasa Indonesia.',
  'Berikan TEPAT SATU kata Bahasa Indonesia (hanya huruf a-z tanpa spasi/tanda baca) yang diawali potongan huruf yang diminta dan tidak ada dalam daftar kata terpakai.',
  'Balas HANYA dengan 1 kata tersebut tanpa penjelasan.',
].join(' ');

export function buildWordValidationPrompt(word: string): string {
  const safeWord = normalizeSambungWord(word).slice(0, 32);
  return `Apakah kata "${safeWord}" adalah kata Bahasa Indonesia yang sah untuk game Sambung Kata?`;
}

export function parseWordValidationJson(
  raw: string,
): { valid: boolean; reason?: string } | null {
  const obj = parseJsonObject(raw);
  if (!obj || typeof obj.valid !== 'boolean') return null;
  const reason =
    typeof obj.reason === 'string' && obj.reason.trim()
      ? obj.reason.trim().slice(0, 80)
      : undefined;
  return { valid: obj.valid, reason };
}

export function buildBotWordPrompt(
  requiredPrefix: string,
  minLength: number,
  usedWords: readonly string[],
): string {
  const recentUsed = usedWords.slice(-25).join(', ');
  return [
    `Berikan 1 kata Bahasa Indonesia (minimal ${minLength} huruf) yang diawali "${requiredPrefix}".`,
    recentUsed ? `Jangan pakai kata berikut: ${recentUsed}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function parseBotWordResponse(raw: string): string | null {
  const firstToken = raw.trim().split(/\s+/)[0] ?? '';
  const clean = normalizeSambungWord(firstToken);
  return /^[a-z]+$/.test(clean) && clean.length >= 2 ? clean : null;
}
