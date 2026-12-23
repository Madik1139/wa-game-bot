import type { SambungKataCommand } from './types.js';

/**
 * Commands reserved for global bot routing or other games that should never
 * be consumed as a direct `.word` submission during Sambung Kata.
 * Players can still submit these words explicitly via `.kata <kata>`.
 */
const RESERVED_DIRECT_WORDS = new Set([
  'help',
  'menu',
  'bantuan',
  'perintah',
  'ai',
  'kuota',
  'quota',
  'rank',
  'leaderboard',
  'lb',
  'top',
  'rule',
  'rules',
  'aturan',
  'hint',
  'saran',
  'hand',
  'h',
  'uno',
  'domino',
  'gaple',
  'cangkulan',
  'remi',
  'kuis',
  'trivia',
  'tebakkata',
  'tk',
  '20q',
  'undercover',
  'uc',
  'abc',
  'abc5dasar',
  '5dasar',
  'sambungkata',
  'sk',
  'wordchain',
  'join',
  'j',
  'leave',
  'start',
  'stop',
  'addbot',
  'joinbot',
  'bot',
  'delbot',
  'removebot',
  'kickbot',
  'status',
  'info',
  'skip',
  'lewati',
  'draw',
  'd',
  'pass',
  'catch',
  'c',
  'u',
  'tanya',
  'q',
  'tebak',
  'g',
  'nyerah',
  'menyerah',
  'clue',
  'vote',
  'kata',
  'k',
  'jawab',
  'jwb',
  'sambung',
  'jari',
  'meja',
]);

export function isSambungKataStartCommand(
  rawText: string,
  prefix: string,
): boolean {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith(prefix)) return false;
  const body = trimmed.slice(prefix.length).trim();
  if (!body) return false;
  const firstWord = body.split(/\s+/)[0].toLowerCase();
  return (
    firstWord === 'sambungkata' ||
    firstWord === 'sk' ||
    firstWord === 'wordchain'
  );
}

export function parseSambungKataCommand(
  rawText: string,
  prefix: string,
  allowDirectWord = false,
): SambungKataCommand | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith(prefix)) return null;
  const body = trimmed.slice(prefix.length).trim();
  if (!body) return null;

  const parts = body.split(/\s+/);
  const cmd = parts[0].toLowerCase();

  if (cmd === 'sambungkata' || cmd === 'sk' || cmd === 'wordchain') {
    return { type: 'create' };
  }

  if (cmd === 'join' || cmd === 'j') {
    return { type: 'join' };
  }

  if (cmd === 'leave') {
    return { type: 'leave' };
  }

  if (cmd === 'addbot' || cmd === 'joinbot' || cmd === 'bot') {
    const parsed = parts[1] ? Number(parts[1]) : 1;
    const count =
      Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 3) : 1;
    return { type: 'addbot', count };
  }

  if (cmd === 'delbot' || cmd === 'removebot' || cmd === 'kickbot') {
    return { type: 'delbot' };
  }

  if (cmd === 'start') {
    return { type: 'start' };
  }

  if (cmd === 'stop') {
    return { type: 'stop' };
  }

  if (cmd === 'status' || cmd === 'info') {
    return { type: 'status' };
  }

  if (cmd === 'rule' || cmd === 'rules' || cmd === 'aturan') {
    return { type: 'rule', args: parts.slice(1) };
  }

  if (
    (cmd === 'kata' || cmd === 'k' || cmd === 'jawab' || cmd === 'jwb' || cmd === 'sambung') &&
    parts.length >= 2
  ) {
    const rest = body.slice(parts[0].length).trim().slice(0, 40);
    if (!rest) return null;
    return { type: 'submit_word', word: rest, isDirect: false };
  }

  if (
    allowDirectWord &&
    parts.length === 1 &&
    !RESERVED_DIRECT_WORDS.has(cmd) &&
    /^[a-zA-Z]+$/.test(parts[0])
  ) {
    return { type: 'submit_word', word: parts[0].slice(0, 40), isDirect: true };
  }

  return null;
}
