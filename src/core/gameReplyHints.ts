/**
 * Short prefix-command examples per game, used to remind players that game answers
 * and commands must start with the bot prefix (replying to the bot without a prefix
 * is not forwarded to AI while a game is active).
 */
export function getGamePrefixHint(moduleId: string, prefix: string): string {
  const p = prefix;
  switch (moduleId) {
    case 'uno':
      return `\`${p}1\` / \`${p}kuning 8\` / \`${p}draw\``;
    case 'domino':
      return `\`${p}1\` / \`${p}1 kiri\` / \`${p}pass\``;
    case 'cangkulan':
      return `\`${p}1\` / \`${p}cangkul\``;
    case 'trivia':
      return `\`${p}a\` / \`${p}b\` / \`${p}c\` / \`${p}d\``;
    case 'twenty_questions':
      return `\`${p}tanya <pertanyaan>\` / \`${p}tebak <kata>\``;
    case 'undercover':
      return `\`${p}clue <teks>\` / \`${p}vote <nomor>\``;
    case 'sambung_kata':
      return `\`${p}kata <jawaban>\``;
    case 'abc_lima_dasar':
      return `\`${p}jawab <jawaban>\` / \`${p}jari <1-10>\``;
    default:
      return `\`${p}help\``;
  }
}

export function formatGamePrefixReminder(
  gameName: string,
  moduleId: string,
  senderName: string,
  prefix: string,
): string {
  return [
    `💡 *${senderName}*, sedang ada game *${gameName}* di chat ini.`,
    `Jawaban/perintah game harus diawali prefix, misal ${getGamePrefixHint(moduleId, prefix)}.`,
    `_Reply ke bot tanpa prefix tidak diteruskan ke AI selama game berjalan. Untuk tanya AI, pakai \`${prefix}ai <pertanyaan>\`._`,
  ].join('\n');
}
