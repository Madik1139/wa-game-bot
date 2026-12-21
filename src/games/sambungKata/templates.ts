import { formatMention } from '../../core/botIdentity.js';
import {
  getAlivePlayers,
  getCurrentPlayer,
  getSambungKataStandings,
  SK_MIN_PLAYERS,
} from './engine.js';
import type {
  SambungKataPlayer,
  SambungKataRules,
  SambungKataSession,
} from './types.js';

function formatHearts(lives: number, maxLives: number): string {
  return '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, maxLives - lives));
}

export function formatSambungKataLobby(
  session: SambungKataSession,
  prefix = '.',
): string {
  const host =
    session.players.find((p) => p.jid === session.hostJid) ?? session.players[0];
  const playerLines = session.players
    .map((p, idx) => `${idx + 1}. ${p.isBot ? `🤖 ${p.name}` : p.name}`)
    .join('\n');
  const r = session.rules;
  const modeLabel = r.chainMode === '2huruf' ? '2 huruf terakhir' : '1 huruf terakhir';
  const valLabel = r.validation === 'ketat' ? 'Ketat (Kamus + AI)' : 'Santai';

  return [
    '🔗 *LOBI SAMBUNG KATA DIBUKA!*',
    `Host: ${formatMention(host.jid, host.name, host.isBot)}`,
    `Pemain (${session.players.length}/10):`,
    playerLines,
    '',
    `⚙️ *Aturan:* ${r.lives} nyawa | ${r.turnTimeoutSec}d/giliran | ${modeLabel} | Min ${r.minWordLength} huruf | Validasi ${valLabel}`,
    `Ketik *${prefix}join* untuk ikut, atau *${prefix}addbot* untuk tambah Bot AI (min. ${SK_MIN_PLAYERS} pemain).`,
    `Ketik *${prefix}rule* untuk ubah aturan, atau *${prefix}start* untuk mulai!`,
  ].join('\n');
}

export function formatSambungKataStart(
  session: SambungKataSession,
  prefix = '.',
): string {
  const current = getCurrentPlayer(session)!;
  const order = session.players
    .map((p, i) => `${i + 1}. ${p.isBot ? `🤖 ${p.name}` : p.name}`)
    .join('\n');

  return [
    '🔗 *SAMBUNG KATA DIMULAI!*',
    '',
    '📋 *Urutan Bermain:*',
    order,
    '',
    `🌱 *Kata Pembuka:* *${session.currentWord.toUpperCase()}*`,
    `🔤 *Awalan Wajib:* *${session.requiredPrefix.toUpperCase()}*`,
    `👉 *Giliran:* ${formatMention(current.jid, current.name, current.isBot)} (${formatHearts(current.lives, current.maxLives)})`,
    `⏱️ Waktu: *${session.rules.turnTimeoutSec} detik* — Ketik \`${prefix}<kata>\` atau \`${prefix}kata <kata>\`!`,
  ].join('\n');
}

export function formatSambungKataTurn(
  session: SambungKataSession,
  acceptedBy?: { name: string; isBot: boolean; word: string; points: number },
  prefix = '.',
): string {
  const current = getCurrentPlayer(session)!;
  const lines: string[] = [];

  if (acceptedBy) {
    const actor = acceptedBy.isBot ? `🤖 *${acceptedBy.name}*` : `*${acceptedBy.name}*`;
    lines.push(
      `✅ ${actor}: *${acceptedBy.word.toUpperCase()}* (+${acceptedBy.points} poin)`,
      '',
    );
  }

  lines.push(
    `🔤 *Lanjutkan dari:* *${session.currentWord.toUpperCase()}* -> awalan *${session.requiredPrefix.toUpperCase()}*`,
    `👉 *Giliran:* ${formatMention(current.jid, current.name, current.isBot)} (${formatHearts(current.lives, current.maxLives)})`,
    `⏱️ *${session.rules.turnTimeoutSec} detik* — Ketik \`${prefix}<kata>\` atau \`${prefix}kata <kata>\` (Kata #${session.usedWords.length})`,
  );

  return lines.join('\n');
}

export function formatSambungKataFailure(
  session: SambungKataSession,
  failedPlayer: SambungKataPlayer,
  eliminated: boolean,
  reason: 'timeout' | 'bot_stuck',
  resetWord?: string,
  prefix = '.',
): string {
  const actor = failedPlayer.isBot
    ? `🤖 *${failedPlayer.name}*`
    : formatMention(failedPlayer.jid, failedPlayer.name, false);

  const header =
    reason === 'bot_stuck'
      ? `🤖 ${actor} kehabisan kata!`
      : `⌛ Waktu habis untuk ${actor}!`;

  const statusLine = eliminated
    ? `💀 *${failedPlayer.name} TERELIMINASI!* (Sisa pemain: ${getAlivePlayers(session).length})`
    : `💔 Nyawa *${failedPlayer.name}* berkurang: ${formatHearts(failedPlayer.lives, failedPlayer.maxLives)}`;

  const next = getCurrentPlayer(session)!;
  const lines = [header, statusLine];

  if (resetWord) {
    lines.push(
      '',
      `🔄 Awalan sebelumnya buntu! Kata pemancing baru: *${resetWord.toUpperCase()}*`,
    );
  }

  lines.push(
    '',
    `🔤 *Awalan Wajib:* *${session.requiredPrefix.toUpperCase()}* (dari *${session.currentWord.toUpperCase()}*)`,
    `👉 *Giliran:* ${formatMention(next.jid, next.name, next.isBot)} (${formatHearts(next.lives, next.maxLives)})`,
    `⏱️ *${session.rules.turnTimeoutSec} detik* — Ketik \`${prefix}<kata>\` atau \`${prefix}kata <kata>\``,
  );

  return lines.join('\n');
}

export function formatSambungKataGameOver(
  session: SambungKataSession,
  prefix = '.',
): string {
  const standings = getSambungKataStandings(session);
  const winner = standings.find((p) => p.jid === session.winnerJid) ?? standings[0];
  const winnerTag = winner
    ? winner.isBot
      ? `🤖 *${winner.name}*`
      : `*${winner.name}* (${formatMention(winner.jid, winner.name, false)})`
    : '-';

  const board = standings
    .map((p, idx) => {
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
      const name = p.isBot ? `🤖 ${p.name}` : p.name;
      return `${medal} *${name}* — ${p.score} poin (${p.wordsCount} kata)`;
    })
    .join('\n');

  return [
    '🏆 *SAMBUNG KATA SELESAI!*',
    `Pemenang terakhir bertahan: ${winnerTag}!`,
    `Total rantai kata: *${session.usedWords.length} kata*`,
    '',
    '📊 *Klasemen Akhir:*',
    board,
    '',
    `Ketik *${prefix}sambungkata* atau *${prefix}sk* untuk main lagi!`,
  ].join('\n');
}

export function formatSambungKataStatus(session: SambungKataSession): string {
  const current = getCurrentPlayer(session);
  const lines = session.players.map((p) => {
    const icon = p.alive ? formatHearts(p.lives, p.maxLives) : '💀';
    const turnMark = current?.jid === p.jid ? ' 👈' : '';
    return `• ${p.isBot ? `🤖 ${p.name}` : p.name}: ${icon} (${p.score} poin)${turnMark}`;
  });
  return [
    '🔗 *STATUS SAMBUNG KATA*',
    `Kata terakhir: *${session.currentWord.toUpperCase()}* -> awalan *${session.requiredPrefix.toUpperCase()}*`,
    `Total kata dipakai: *${session.usedWords.length}*`,
    '',
    ...lines,
  ].join('\n');
}

export function formatSambungKataRulesMessage(
  rules: SambungKataRules,
  prefix = '.',
): string {
  const modeLabel =
    rules.chainMode === '2huruf'
      ? '2 huruf terakhir (`2huruf`)'
      : '1 huruf terakhir (`1huruf`)';
  const valLabel =
    rules.validation === 'ketat'
      ? 'Ketat — Kamus + AI (`ketat`)'
      : 'Santai — Alfabet bebas (`santai`)';

  return [
    '⚙️ *ATURAN SAMBUNG KATA SAAT INI*',
    `• Nyawa (\`${prefix}rule sambungkata lives 2\`): *${rules.lives} nyawa* (1–5)`,
    `• Waktu Giliran (\`${prefix}rule sambungkata timer 25\`): *${rules.turnTimeoutSec} detik* (10–60)`,
    `• Mode Sambung (\`${prefix}rule sambungkata mode 1huruf|2huruf\`): *${modeLabel}*`,
    `• Panjang Minimal (\`${prefix}rule sambungkata min 3\`): *${rules.minWordLength} huruf* (2–6)`,
    `• Validasi Kata (\`${prefix}rule sambungkata validasi ketat|santai\`): *${valLabel}*`,
    '',
    `🔄 Reset ke standar: \`${prefix}rule sambungkata reset\``,
  ].join('\n');
}

export function formatSambungKataHelp(prefix = '.'): string {
  return [
    '🔗 *Panduan Sambung Kata (Grup, 2–10 Pemain)*',
    '',
    '📌 *Lobi & Aturan*',
    `• *${prefix}sambungkata* / *${prefix}sk* — Buka lobi Sambung Kata`,
    `• *${prefix}join* (${prefix}j) — Gabung lobi`,
    `• *${prefix}addbot* [1-3] / *${prefix}delbot* — Tambah/hapus Bot AI`,
    `• *${prefix}rule* — Lihat/atur nyawa, timer, mode 1/2 huruf, & validasi`,
    `• *${prefix}start* — Mulai permainan`,
    '',
    '🗣️ *Cara Bermain*',
    `• Sambung kata dari huruf terakhir kata sebelumnya dengan \`${prefix}<kata>\` atau \`${prefix}kata <kata>\` (contoh: \`${prefix}laut\`)`,
    `• Kata harus Bahasa Indonesia valid, belum pernah dipakai, dan tidak boleh kehabisan waktu`,
    `• Pemain yang kehabisan nyawa tereliminasi — pemain terakhir bertahan menang!`,
    `• *${prefix}status* — Cek sisa nyawa & awalan aktif`,
    `• *${prefix}leave* / *${prefix}stop* — Menyerah atau hentikan permainan`,
  ].join('\n');
}
