import type { AbcCommand, AbcPhase } from './types.js';

export const ABC_MIN_ROUNDS = 3;
export const ABC_MAX_ROUNDS = 10;

const RESERVED_DIRECT_TOKENS = new Set([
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
  'jari',
  'angka',
  'meja',
]);

export function isAbcStartCommand(rawText: string, prefix: string): boolean {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith(prefix)) return false;
  const body = trimmed.slice(prefix.length).trim();
  if (!body) return false;
  const firstWord = body.split(/\s+/)[0].toLowerCase();
  return firstWord === 'abc' || firstWord === 'abc5dasar' || firstWord === '5dasar';
}

export function parseAbcCommand(
  rawText: string,
  prefix: string,
  phase?: AbcPhase,
): AbcCommand | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith(prefix)) return null;
  const body = trimmed.slice(prefix.length).trim();
  if (!body) return null;

  const parts = body.split(/\s+/);
  const cmd = parts[0].toLowerCase();

  if (cmd === 'abc' || cmd === 'abc5dasar' || cmd === '5dasar') {
    let rounds: number | undefined;
    if (parts[1] && /^\d+$/.test(parts[1])) {
      const parsed = Number(parts[1]);
      rounds = Math.max(ABC_MIN_ROUNDS, Math.min(ABC_MAX_ROUNDS, parsed));
    }
    return { type: 'create', rounds };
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

  if (cmd === 'skip' || cmd === 'lewati') {
    return { type: 'skip' };
  }

  if (cmd === 'status' || cmd === 'info') {
    return { type: 'status' };
  }

  if (cmd === 'rule' || cmd === 'rules' || cmd === 'aturan') {
    return { type: 'rule', args: parts.slice(1) };
  }

  if ((cmd === 'jari' || cmd === 'angka') && parts[1]) {
    if (/^\d+$/.test(parts[1])) {
      return { type: 'finger', count: Number(parts[1]), isDirect: false };
    }
  }

  if (
    phase === 'FINGER_PHASE' &&
    parts.length === 1 &&
    /^\d+$/.test(parts[0])
  ) {
    return { type: 'finger', count: Number(parts[0]), isDirect: true };
  }

  if (
    (cmd === 'jawab' || cmd === 'jwb' || cmd === 'kata' || cmd === 'k') &&
    parts.length >= 2
  ) {
    const rest = body.slice(parts[0].length).trim().slice(0, 50);
    if (!rest) return null;
    return { type: 'answer', text: rest, isDirect: false };
  }

  if (
    phase === 'ANSWER_PHASE' &&
    !RESERVED_DIRECT_TOKENS.has(cmd) &&
    parts.length <= 3 &&
    /^[a-zA-Z][a-zA-Z\s-]*$/.test(body)
  ) {
    return { type: 'answer', text: body.slice(0, 50), isDirect: true };
  }

  return null;
}
