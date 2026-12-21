import { formatMention } from '../../core/botIdentity.js';
import {
  ABC_DUPLICATE_POINTS,
  ABC_MIN_PLAYERS,
  ABC_UNIQUE_POINTS,
  getAbcStandings,
} from './engine.js';
import type {
  AbcEvaluatedAnswer,
  AbcRules,
  AbcSession,
} from './types.js';

export function formatAbcLobby(session: AbcSession, prefix = '.'): string {
  const host =
    session.players.find((p) => p.jid === session.hostJid) ?? session.players[0];
  const playerLines = session.players
    .map((p, idx) => `${idx + 1}. ${p.isBot ? `🤖 ${p.name}` : p.name}`)
    .join('\n');
  const r = session.rules;
  const letterLabel =
    r.letterMode === 'jari'
      ? `Hitung Jari (${r.fingerTimeoutSec}d)`
      : 'Acak Otomatis';
  const scoreLabel =
    r.scoringMode === 'rebutan' ? 'Rebutan Cepat' : 'Semua Jawab (Unik/Sama)';

  return [
    '🖐️ *LOBI ABC 5 DASAR DIBUKA!*',
    `Host: ${formatMention(host.jid, host.name, host.isBot)}`,
    `Pemain (${session.players.length}/10):`,
    playerLines,
    '',
    `⚙️ *Aturan:* ${r.rounds} ronde | Huruf: *${letterLabel}* | Jawab: ${r.answerTimeoutSec}d | Skor: *${scoreLabel}*`,
    `Ketik *${prefix}join* untuk ikut, atau *${prefix}addbot* untuk tambah Bot AI (min. ${ABC_MIN_PLAYERS} pemain).`,
    `Ketik *${prefix}rule* untuk ubah mode (jari/acak, ronde, skor), atau *${prefix}start* untuk mulai!`,
  ].join('\n');
}

export function formatAbcFingerPhase(
  session: AbcSession,
  prefix = '.',
): string {
  const cat = session.currentCategory!;
  const humanCount = session.players.filter((p) => !p.isBot).length;
  return [
    `🖐️ *ABC 5 DASAR — RONDE ${session.currentRound}/${session.totalRounds}*`,
    `📂 *Kategori:* ${cat.emoji} *${cat.label}*`,
    '',
    '✋ *FASE HITUNG JARI (RAHASIA VIA DM)*',
    `Kirim jumlah jarimu *1–10* lewat *DM pribadi ke bot* dengan \`${prefix}1\` s/d \`${prefix}10\` atau \`${prefix}jari <angka>\` agar pemain lain tidak bisa mengintip!`,
    `_(Atau kirim langsung di grup jika ingin cepat — semua angka baru dibuka bersamaan saat semua setor / waktu habis.)_`,
    `⏱️ Waktu: *${session.rules.fingerTimeoutSec} detik* (${humanCount} pemain).`,
    '_Total jari semua pemain akan dihitung urut A, B, C, ... Z untuk menentukan huruf awal ronde ini!_',
  ].join('\n');
}

export function formatAbcFingerRevealAndPrompt(
  session: AbcSession,
  fingerEntries: ReadonlyArray<{ name: string; isBot: boolean; count: number }>,
  totalFingers: number,
  usedRandomFallback: boolean,
  prefix = '.',
): string {
  const cat = session.currentCategory!;
  const fingerLines = usedRandomFallback
    ? ['_(Tidak ada yang setor jari -> bot mengundi angka otomatis)_']
    : fingerEntries.map(
        (e) => `• ${e.isBot ? `🤖 ${e.name}` : e.name}: *${e.count} jari*`,
      );

  const modeHint =
    session.rules.scoringMode === 'rebutan'
      ? '⚡ *Mode Rebutan:* Pemain pertama yang menjawab benar langsung dapat +100 poin!'
      : `💡 Unik = *+${ABC_UNIQUE_POINTS}*, sama dengan pemain lain = *+${ABC_DUPLICATE_POINTS}*`;

  return [
    `🖐️ *HASIL HITUNG JARI — RONDE ${session.currentRound}/${session.totalRounds}*`,
    ...fingerLines,
    `➕ *Total:* *${totalFingers} jari* -> A, B, C... *${session.currentLetter}*!`,
    '',
    `🔤 *HURUF AWAL:* *${session.currentLetter}*`,
    `📂 *KATEGORI:* ${cat.emoji} *${cat.label}*`,
    `⏱️ Waktu: *${session.rules.answerTimeoutSec} detik*`,
    `Jawab dengan \`${prefix}<kata>\` atau \`${prefix}jawab <kata>\` (contoh: \`${prefix}mangga\`)`,
    modeHint,
  ].join('\n');
}

export function formatAbcRandomLetterPrompt(
  session: AbcSession,
  prefix = '.',
): string {
  const cat = session.currentCategory!;
  const modeHint =
    session.rules.scoringMode === 'rebutan'
      ? '⚡ *Mode Rebutan:* Pemain pertama yang menjawab benar langsung dapat +100 poin!'
      : `💡 Unik = *+${ABC_UNIQUE_POINTS}*, sama dengan pemain lain = *+${ABC_DUPLICATE_POINTS}*`;

  return [
    `🔤 *ABC 5 DASAR — RONDE ${session.currentRound}/${session.totalRounds}*`,
    `🔤 *HURUF AWAL:* *${session.currentLetter}*`,
    `📂 *KATEGORI:* ${cat.emoji} *${cat.label}*`,
    `⏱️ Waktu: *${session.rules.answerTimeoutSec} detik*`,
    `Jawab dengan \`${prefix}<kata>\` atau \`${prefix}jawab <kata>\`!`,
    modeHint,
  ].join('\n');
}

export function formatAbcRebutanWin(
  session: AbcSession,
  winnerName: string,
  answer: string,
  points: number,
  hasNextRound: boolean,
): string {
  const cat = session.currentCategory!;
  return [
    `⚡ *JAWABAN BENAR! (RONDE ${session.currentRound}/${session.totalRounds})*`,
    `🎉 *${winnerName}* menjawab *${answer.toUpperCase()}* (${cat.emoji} ${cat.label}, huruf *${session.currentLetter}*) -> *+${points} poin*!`,
    hasNextRound
      ? '⏭️ Menyiapkan ronde berikutnya...'
      : '🏁 Menghitung klasemen akhir...',
  ].join('\n');
}

export function formatAbcRoundSummary(
  session: AbcSession,
  evaluated: readonly AbcEvaluatedAnswer[],
  hasNextRound: boolean,
): string {
  const cat = session.currentCategory!;
  const answerLines =
    evaluated.length > 0
      ? evaluated.map((e) => {
          const actor = e.isBot ? `🤖 *${e.playerName}*` : `*${e.playerName}*`;
          if (!e.valid) {
            const detail = e.reason ? ` (${e.reason})` : '';
            return `• ${actor}: "${e.answer}" -> ❌ Ditolak${detail} (0)`;
          }
          if (e.unique) {
            return `• ${actor}: *${e.answer}* -> ✅ Unik (*+${e.points}*)`;
          }
          return `• ${actor}: *${e.answer}* -> 🤝 Kembar (*+${e.points}*)`;
        })
      : ['_(Tidak ada jawaban yang masuk pada ronde ini)_'];

  const standings = getAbcStandings(session)
    .slice(0, 5)
    .map((p, idx) => `${idx + 1}. ${p.isBot ? `🤖 ${p.name}` : p.name}: *${p.score}* poin`);

  return [
    `📊 *HASIL RONDE ${session.currentRound}/${session.totalRounds}* (${cat.emoji} ${cat.label} — Huruf *${session.currentLetter}*)`,
    '',
    ...answerLines,
    '',
    '🏅 *Klasemen Sementara:*',
    ...standings,
    '',
    hasNextRound
      ? '⏭️ Ronde berikutnya dimulai dalam beberapa detik...'
      : '🏁 Semua ronde selesai!',
  ].join('\n');
}

export function formatAbcGameOver(
  session: AbcSession,
  stoppedEarly = false,
  prefix = '.',
): string {
  const standings = getAbcStandings(session);
  const lines = standings.map((p, idx) => {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
    const name = p.isBot ? `🤖 ${p.name}` : p.name;
    return `${medal} *${name}* — *${p.score} poin* (${p.validAnswers} benar, ${p.uniqueAnswers} unik)`;
  });

  const winner = standings[0];
  const winnerLine =
    !stoppedEarly && winner && winner.score > 0
      ? `🎉 Selamat kepada ${winner.isBot ? `🤖 *${winner.name}*` : formatMention(winner.jid, winner.name, false)} sebagai juara ABC 5 Dasar!`
      : '';

  return [
    stoppedEarly ? '🛑 *ABC 5 DASAR DIHENTIKAN*' : '🏆 *ABC 5 DASAR SELESAI!*',
    winnerLine,
    '',
    '📊 *Klasemen Akhir:*',
    ...lines,
    '',
    `Ketik *${prefix}abc* untuk main ronde baru!`,
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n');
}

export function formatAbcRulesMessage(rules: AbcRules, prefix = '.'): string {
  const letterLabel =
    rules.letterMode === 'jari'
      ? 'Hitung Jari Pemain A–Z (`jari`)'
      : 'Acak Otomatis oleh Bot (`acak`)';
  const scoreLabel =
    rules.scoringMode === 'rebutan'
      ? 'Rebutan tercepat (`rebutan`)'
      : 'Semua jawab — Unik +100 / Sama +50 (`unik`)';

  return [
    '⚙️ *ATURAN ABC 5 DASAR SAAT INI*',
    `• Penentu Huruf (\`${prefix}rule abc mode jari|acak\`): *${letterLabel}*`,
    `• Jumlah Ronde (\`${prefix}rule abc rounds 5\`): *${rules.rounds} ronde* (3–10)`,
    `• Waktu Setor Jari (\`${prefix}rule abc jaritimer 20\`): *${rules.fingerTimeoutSec} detik* (10–45)`,
    `• Waktu Jawab (\`${prefix}rule abc timer 30\`): *${rules.answerTimeoutSec} detik* (15–60)`,
    `• Mode Skor (\`${prefix}rule abc skor unik|rebutan\`): *${scoreLabel}*`,
    '',
    `🔄 Reset ke standar: \`${prefix}rule abc reset\``,
  ].join('\n');
}

export function formatAbcHelp(prefix = '.'): string {
  return [
    '🖐️ *Panduan ABC 5 Dasar (Grup, 2–10 Pemain)*',
    '',
    '📌 *Lobi & Aturan*',
    `• *${prefix}abc* / *${prefix}abc5dasar* / *${prefix}5dasar* [ronde] — Buka lobi`,
    `• *${prefix}join* (${prefix}j) — Gabung lobi`,
    `• *${prefix}addbot* [1-3] / *${prefix}delbot* — Tambah/hapus Bot AI`,
    `• *${prefix}rule* — Ubah mode huruf (\`jari\` / \`acak\`), jumlah ronde, timer, & mode skor`,
    `• *${prefix}start* — Mulai permainan`,
    '',
    '🔤 *Cara Bermain*',
    `1. *(Mode Jari)* Tiap awal ronde, kirim jumlah jarimu *1–10* secara rahasia lewat *DM ke bot* (\`${prefix}1\`–\`${prefix}10\` atau \`${prefix}jari <angka>\`). Semua jari dibuka bersamaan & dihitung A, B, C... Z untuk menentukan huruf awal!`,
    `2. Jawab kata sesuai *kategori* & *huruf awal* dengan \`${prefix}<kata>\` atau \`${prefix}jawab <kata>\` (contoh: \`${prefix}mangga\`, \`${prefix}nasi goreng\`).`,
    `3. Jawaban valid & unik = *+100 poin*, sama dengan pemain lain = *+50 poin*!`,
    `• *${prefix}skip* — Lewati fase saat ini (Host / Admin)`,
    `• *${prefix}stop* — Hentikan permainan (Host / Admin)`,
  ].join('\n');
}
