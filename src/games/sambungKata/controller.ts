import type { BotIncomingContext, BotServices } from '../../core/botServices.js';
import type { GameModule } from '../../core/gameModule.js';
import { GameRulesCache } from '../../core/rulesCache.js';
import { SessionStore, SessionStoreError } from '../../core/sessionStore.js';
import {
  isSambungKataStartCommand,
  parseSambungKataCommand,
} from './commands.js';
import {
  addSambungKataBots,
  applySambungTurnFailure,
  applyValidSambungWord,
  createSambungKataLobby,
  DEFAULT_SAMBUNG_KATA_RULES,
  getAlivePlayers,
  getCurrentPlayer,
  getEffectiveSambungKataRules,
  isInLocalDictionary,
  isPlausibleIndonesianWord,
  joinSambungKataLobby,
  leaveSambungKataLobby,
  pickLocalBotWord,
  precheckSambungWord,
  removeSambungKataBot,
  SambungKataEngineError,
  SK_MIN_PLAYERS,
  startSambungKataGame,
  surrenderSambungKataPlayer,
  updateSambungKataRules,
} from './engine.js';
import {
  buildBotWordPrompt,
  buildWordValidationPrompt,
  parseBotWordResponse,
  parseWordValidationJson,
  SAMBUNG_KATA_BOT_SYSTEM_INSTRUCTION,
  SAMBUNG_KATA_VALIDATE_SYSTEM_INSTRUCTION,
} from './prompts.js';
import {
  formatSambungKataFailure,
  formatSambungKataGameOver,
  formatSambungKataHelp,
  formatSambungKataLobby,
  formatSambungKataRulesMessage,
  formatSambungKataStart,
  formatSambungKataStatus,
  formatSambungKataTurn,
} from './templates.js';
import type { SambungKataRules, SambungKataSession } from './types.js';

export interface SambungKataControllerOptions {
  lobbyTimeoutMs?: number;
  turnTimeoutMs?: number;
  rng?: () => number;
}

const DEFAULT_LOBBY_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Isolated GameModule controller for Sambung Kata (Indonesian Word Chain).
 */
export class SambungKataController implements GameModule {
  readonly id = 'sambung_kata';
  readonly displayName = 'Sambung Kata';
  readonly aliases = ['sambungkata', 'sk', 'wordchain'] as const;

  private readonly services: BotServices;
  private readonly store = new SessionStore<SambungKataSession>();
  private readonly rulesCache: GameRulesCache<SambungKataRules>;
  private readonly lobbyTimeoutMs: number;
  private readonly turnTimeoutMsOverride?: number;
  private readonly rng: () => number;

  constructor(
    services: BotServices,
    options: SambungKataControllerOptions = {},
  ) {
    this.services = services;
    this.lobbyTimeoutMs = options.lobbyTimeoutMs ?? DEFAULT_LOBBY_TIMEOUT_MS;
    this.turnTimeoutMsOverride = options.turnTimeoutMs;
    this.rng = options.rng ?? Math.random;
    this.rulesCache = new GameRulesCache(
      this.id,
      DEFAULT_SAMBUNG_KATA_RULES,
      (base, patch) =>
        getEffectiveSambungKataRules({ rules: { ...base, ...patch } }),
      () => this.services.stats,
    );
  }

  private getSavedRules(chatJid: string): SambungKataRules {
    return this.rulesCache.get(chatJid);
  }

  private saveRules(chatJid: string, rules: SambungKataRules): void {
    this.rulesCache.save(chatJid, rules);
  }

  private getTurnTimeoutMs(session: SambungKataSession): number {
    return (
      this.turnTimeoutMsOverride ??
      getEffectiveSambungKataRules(session).turnTimeoutSec * 1000
    );
  }

  hasActiveSession(chatJid: string): boolean {
    return this.store.has(chatJid);
  }

  isStartCommand(rawText: string, prefix: string): boolean {
    return isSambungKataStartCommand(rawText, prefix);
  }

  getHelpText(prefix: string): string {
    return formatSambungKataHelp(prefix);
  }

  getAiContextSummary(chatJid: string): string | null {
    const session = this.store.get(chatJid);
    if (!session) return null;
    const current = getCurrentPlayer(session);
    return [
      '[KONTEKS GAME AKTIF: SAMBUNG KATA]',
      `Fase: ${session.phase} | Pemain hidup: ${getAlivePlayers(session).length}/${session.players.length}`,
      session.phase === 'PLAYING'
        ? `Kata terakhir: ${session.currentWord} | Awalan wajib: ${session.requiredPrefix} | Giliran: ${current?.name ?? '-'}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  clearAll(): void {
    this.rulesCache.clear();
    this.store.clearAll();
  }

  private scheduleLobbyTimeout(groupJid: string): void {
    this.store.setTimer(groupJid, 'lobby', this.lobbyTimeoutMs, async () => {
      try {
        const removed = await this.store.deleteWithLock(
          groupJid,
          (s) => s.phase === 'LOBBY',
        );
        if (!removed) return;
        await this.services.enqueueText(
          groupJid,
          '⌛ Lobi Sambung Kata ditutup otomatis karena tidak dimulai dalam 5 menit.',
        );
      } catch (err) {
        if (!(err instanceof SessionStoreError)) {
          this.services.onError?.('sambungKata.lobbyTimeout', err);
        }
      }
    });
  }

  private scheduleTurnOrBot(groupJid: string): void {
    const session = this.store.get(groupJid);
    if (!session || session.phase !== 'PLAYING') return;
    const current = getCurrentPlayer(session);
    if (!current) return;

    this.store.clearTimer(groupJid, 'turn');
    this.store.clearTimer(groupJid, 'botTurn');

    const expectedTurn = session.turnNumber;
    if (current.isBot) {
      this.store.setTimer(
        groupJid,
        'botTurn',
        this.services.botTurnDelayMs,
        async () => {
          await this.executeBotTurn(groupJid, current.jid, expectedTurn);
        },
      );
      return;
    }

    this.store.setTimer(
      groupJid,
      'turn',
      this.getTurnTimeoutMs(session),
      async () => {
        await this.handleTurnTimeout(groupJid, expectedTurn);
      },
    );
  }

  private async validateWordWithAi(
    word: string,
  ): Promise<{ valid: boolean; reason?: string }> {
    if (this.services.aiClient?.generate) {
      try {
        const raw = await this.services.aiClient.generate({
          systemInstruction: SAMBUNG_KATA_VALIDATE_SYSTEM_INSTRUCTION,
          prompt: buildWordValidationPrompt(word),
          maxOutputTokens: 60,
          temperature: 0.1,
        });
        const parsed = parseWordValidationJson(raw);
        if (parsed) {
          return parsed;
        }
      } catch (err) {
        this.services.onError?.('sambungKata.validateWord', err);
      }
    }

    const plausible = isPlausibleIndonesianWord(word);
    return plausible
      ? { valid: true }
      : { valid: false, reason: 'bukan kata Bahasa Indonesia yang valid' };
  }

  private async pickBotWord(session: SambungKataSession): Promise<string | null> {
    const localWord = pickLocalBotWord(session, this.rng);
    if (localWord) return localWord;

    if (this.services.aiClient?.generate) {
      try {
        const raw = await this.services.aiClient.generate({
          systemInstruction: SAMBUNG_KATA_BOT_SYSTEM_INSTRUCTION,
          prompt: buildBotWordPrompt(
            session.requiredPrefix,
            session.rules.minWordLength,
            session.usedWords,
          ),
          maxOutputTokens: 30,
          temperature: 0.7,
        });
        const parsed = parseBotWordResponse(raw);
        if (
          parsed &&
          parsed.length >= session.rules.minWordLength &&
          parsed.startsWith(session.requiredPrefix) &&
          !session.usedWords.includes(parsed)
        ) {
          return parsed;
        }
      } catch (err) {
        this.services.onError?.('sambungKata.botWord', err);
      }
    }

    return null;
  }

  private async executeBotTurn(
    groupJid: string,
    botJid: string,
    expectedTurn: number,
  ): Promise<void> {
    const snapshot = this.store.get(groupJid);
    if (
      !snapshot ||
      snapshot.phase !== 'PLAYING' ||
      snapshot.turnNumber !== expectedTurn
    ) {
      return;
    }
    const current = getCurrentPlayer(snapshot);
    if (!current || current.jid !== botJid) return;

    if (getAlivePlayers(snapshot).every((p) => p.isBot)) {
      await this.store.deleteWithLock(groupJid).catch(() => {});
      await this.services.enqueueText(
        groupJid,
        '🛑 Tidak ada pemain manusia yang masih aktif. Sesi Sambung Kata ditutup.',
      );
      return;
    }

    const chosenWord = await this.pickBotWord(snapshot);
    const prefix = this.services.getPrefix();

    try {
      if (chosenWord) {
        const applied = await this.store.withLock(groupJid, (session) => {
          if (
            session.phase !== 'PLAYING' ||
            session.turnNumber !== expectedTurn
          ) {
            return null;
          }
          const res = applyValidSambungWord(
            session,
            botJid,
            chosenWord,
            this.services.nowFn(),
          );
          this.store.set(groupJid, res.session);
          return res;
        });

        if (!applied) return;
        const nextPlayer = getCurrentPlayer(applied.session);
        await this.services.enqueueText(
          groupJid,
          formatSambungKataTurn(
            applied.session,
            {
              name: applied.player.name,
              isBot: true,
              word: chosenWord,
              points: applied.pointsAwarded,
            },
            prefix,
          ),
          nextPlayer && !nextPlayer.isBot ? [nextPlayer.jid] : undefined,
        );
        this.scheduleTurnOrBot(groupJid);
        return;
      }

      // Bot stuck -> lose a life
      const outcome = await this.store.withLock(groupJid, (session) => {
        if (
          session.phase !== 'PLAYING' ||
          session.turnNumber !== expectedTurn
        ) {
          return null;
        }
        const fail = applySambungTurnFailure(
          session,
          this.rng,
          this.services.nowFn(),
        );
        const onlyBotsAlive =
          !fail.finished && getAlivePlayers(fail.session).every((p) => p.isBot);
        if (fail.finished || onlyBotsAlive) {
          this.store.delete(groupJid);
        } else {
          this.store.set(groupJid, fail.session);
        }
        return { ...fail, onlyBotsAlive };
      });

      if (!outcome) return;
      if (outcome.onlyBotsAlive) {
        await this.services.enqueueText(
          groupJid,
          `⌛ Waktu *${outcome.failedPlayer.name}* habis dan tereliminasi! Karena hanya tersisa Bot AI, sesi Sambung Kata ditutup.`,
        );
        return;
      }
      if (outcome.finished) {
        this.recordStats(outcome.session);
        await this.services.enqueueText(
          groupJid,
          `🤖 *${outcome.failedPlayer.name}* kehabisan kata dan tereliminasi!`,
        );
        await this.services.enqueueText(
          groupJid,
          formatSambungKataGameOver(outcome.session, prefix),
        );
        return;
      }

      const nextPlayer = getCurrentPlayer(outcome.session);
      await this.services.enqueueText(
        groupJid,
        formatSambungKataFailure(
          outcome.session,
          outcome.failedPlayer,
          outcome.eliminated,
          'bot_stuck',
          outcome.resetWord,
          prefix,
        ),
        nextPlayer && !nextPlayer.isBot ? [nextPlayer.jid] : undefined,
      );
      this.scheduleTurnOrBot(groupJid);
    } catch (err) {
      if (!(err instanceof SessionStoreError)) {
        this.services.onError?.('sambungKata.botTurn', err);
      }
    }
  }

  private async handleTurnTimeout(
    groupJid: string,
    expectedTurn: number,
  ): Promise<void> {
    const prefix = this.services.getPrefix();
    try {
      const outcome = await this.store.withLock(groupJid, (session) => {
        if (
          session.phase !== 'PLAYING' ||
          session.turnNumber !== expectedTurn
        ) {
          return null;
        }
        const fail = applySambungTurnFailure(
          session,
          this.rng,
          this.services.nowFn(),
        );
        const onlyBotsAlive =
          !fail.finished && getAlivePlayers(fail.session).every((p) => p.isBot);
        if (fail.finished || onlyBotsAlive) {
          this.store.delete(groupJid);
        } else {
          this.store.set(groupJid, fail.session);
        }
        return { ...fail, onlyBotsAlive };
      });

      if (!outcome) return;
      if (outcome.onlyBotsAlive) {
        await this.services.enqueueText(
          groupJid,
          `⌛ Waktu *${outcome.failedPlayer.name}* habis dan tereliminasi! Karena hanya tersisa Bot AI, sesi Sambung Kata ditutup.`,
        );
        return;
      }
      if (outcome.finished) {
        this.recordStats(outcome.session);
        await this.services.enqueueText(
          groupJid,
          `⌛ Waktu *${outcome.failedPlayer.name}* habis dan tereliminasi!`,
        );
        await this.services.enqueueText(
          groupJid,
          formatSambungKataGameOver(outcome.session, prefix),
        );
        return;
      }

      const nextPlayer = getCurrentPlayer(outcome.session);
      const mentions: string[] = [];
      if (!outcome.failedPlayer.isBot) mentions.push(outcome.failedPlayer.jid);
      if (nextPlayer && !nextPlayer.isBot) mentions.push(nextPlayer.jid);

      await this.services.enqueueText(
        groupJid,
        formatSambungKataFailure(
          outcome.session,
          outcome.failedPlayer,
          outcome.eliminated,
          'timeout',
          outcome.resetWord,
          prefix,
        ),
        mentions.length > 0 ? Array.from(new Set(mentions)) : undefined,
      );
      this.scheduleTurnOrBot(groupJid);
    } catch (err) {
      if (!(err instanceof SessionStoreError)) {
        this.services.onError?.('sambungKata.timeout', err);
      }
    }
  }

  private recordStats(session: SambungKataSession): void {
    if (!this.services.stats || !session.winnerJid) return;
    const humanPlayers = session.players.filter((p) => !p.isBot);
    // Prevent solo vs Bot farming from polluting leaderboard
    if (humanPlayers.length < 2) return;

    try {
      this.services.stats.recordMinigameResult({
        gameType: this.id,
        participants: humanPlayers.map((p) => ({
          jid: p.jid,
          name: p.name,
          isWinner: p.jid === session.winnerJid,
          points: p.score,
        })),
        endedAt: this.services.nowFn(),
      });
    } catch (err) {
      this.services.onError?.('sambungKata.stats', err);
    }
  }

  private formatEngineError(
    code: SambungKataEngineError['code'],
    prefix: string,
  ): string {
    switch (code) {
      case 'ALREADY_JOINED':
        return 'ℹ️ Kamu sudah bergabung di lobi Sambung Kata.';
      case 'ROOM_FULL':
        return '🚫 Lobi Sambung Kata sudah penuh (maksimal 10 pemain).';
      case 'NOT_ENOUGH_PLAYERS':
        return `⚠️ Minimal *${SK_MIN_PLAYERS} pemain* untuk memulai Sambung Kata. Ajak teman atau ketik \`${prefix}addbot\`.`;
      case 'NOT_YOUR_TURN':
        return '⏳ Sabar, bukan giliranmu sekarang.';
      case 'PLAYER_NOT_FOUND':
        return 'ℹ️ Kamu tidak terdaftar dalam permainan Sambung Kata ini.';
      default:
        return '⚠️ Perintah tidak berlaku pada fase permainan saat ini.';
    }
  }

  async handleMessage(ctx: BotIncomingContext): Promise<boolean> {
    const prefix = this.services.getPrefix();
    const existing = this.store.get(ctx.chatJid);
    const allowDirectWord = Boolean(existing && existing.phase === 'PLAYING');
    const cmd = parseSambungKataCommand(ctx.text, prefix, allowDirectWord);
    if (!cmd) return false;

    if (!ctx.isGroup) {
      if (cmd.type === 'create') {
        await this.services.enqueueText(
          ctx.senderJid,
          `ℹ️ Sambung Kata dimainkan di *grup WhatsApp* (minimal ${SK_MIN_PLAYERS} pemain, bisa lawan Bot AI dengan \`${prefix}addbot\`). Buka lobi di grup dengan \`${prefix}sambungkata\`!`,
        );
        return true;
      }
      return false;
    }

    const groupJid = ctx.chatJid;

    if (cmd.type === 'create') {
      if (this.store.has(groupJid)) {
        await this.services.enqueueText(
          groupJid,
          'ℹ️ Sesi Sambung Kata sudah aktif di grup ini.',
        );
        return true;
      }
      const lobby = createSambungKataLobby(
        groupJid,
        ctx.senderJid,
        ctx.senderName,
        this.services.nowFn(),
        this.getSavedRules(groupJid),
      );
      lobby.groupName = ctx.groupName;
      this.store.set(groupJid, lobby);
      this.scheduleLobbyTimeout(groupJid);
      await this.services.enqueueText(
        groupJid,
        formatSambungKataLobby(lobby, prefix),
        [ctx.senderJid],
      );
      return true;
    }

    if (!this.store.has(groupJid)) {
      return false;
    }

    try {
      switch (cmd.type) {
        case 'join': {
          const updated = await this.store.withLock(groupJid, (session) => {
            const next = joinSambungKataLobby(
              session,
              ctx.senderJid,
              ctx.senderName,
              false,
              this.services.nowFn(),
            );
            this.store.set(groupJid, next);
            return next;
          });
          this.scheduleLobbyTimeout(groupJid);
          await this.services.enqueueText(
            groupJid,
            formatSambungKataLobby(updated, prefix),
            [ctx.senderJid],
          );
          return true;
        }

        case 'leave': {
          const snapshot = this.store.get(groupJid);
          if (!snapshot) return false;

          if (snapshot.phase === 'LOBBY') {
            const res = await this.store.withLock(groupJid, (session) => {
              const left = leaveSambungKataLobby(
                session,
                ctx.senderJid,
                this.services.nowFn(),
              );
              if (left.dissolved) {
                this.store.delete(groupJid);
              } else {
                this.store.set(groupJid, left.session);
              }
              return left;
            });
            await this.services.enqueueText(
              groupJid,
              res.dissolved
                ? 'ℹ️ Semua pemain manusia keluar. Lobi Sambung Kata ditutup.'
                : formatSambungKataLobby(res.session, prefix),
            );
            return true;
          }

          if (snapshot.phase === 'PLAYING') {
            const res = await this.store.withLock(groupJid, (session) => {
              const out = surrenderSambungKataPlayer(
                session,
                ctx.senderJid,
                this.services.nowFn(),
              );
              const onlyBotsAlive =
                !out.finished &&
                getAlivePlayers(out.session).every((p) => p.isBot);
              if (out.finished || onlyBotsAlive) {
                this.store.delete(groupJid);
              } else {
                this.store.set(groupJid, out.session);
              }
              return { ...out, onlyBotsAlive };
            });

            if (res.onlyBotsAlive) {
              await this.services.enqueueText(
                groupJid,
                `🏳️ *${res.player.name}* keluar dari permainan. Karena hanya tersisa Bot AI, sesi Sambung Kata ditutup.`,
              );
              return true;
            }

            if (res.finished) {
              this.recordStats(res.session);
              await this.services.enqueueText(
                groupJid,
                `🏳️ *${res.player.name}* keluar dari permainan.`,
              );
              await this.services.enqueueText(
                groupJid,
                formatSambungKataGameOver(res.session, prefix),
              );
              return true;
            }

            await this.services.enqueueText(
              groupJid,
              `🏳️ *${res.player.name}* keluar dari permainan. Sisa pemain: *${getAlivePlayers(res.session).length}*.`,
            );
            if (res.wasCurrentTurn) {
              const nextPlayer = getCurrentPlayer(res.session);
              await this.services.enqueueText(
                groupJid,
                formatSambungKataTurn(res.session, undefined, prefix),
                nextPlayer && !nextPlayer.isBot ? [nextPlayer.jid] : undefined,
              );
              this.scheduleTurnOrBot(groupJid);
            }
            return true;
          }
          return true;
        }

        case 'addbot': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
            await this.services.enqueueText(
              groupJid,
              '🚫 Hanya Host meja atau Admin Grup yang dapat menambahkan Bot AI.',
            );
            return true;
          }
          const res = await this.store.withLock(groupJid, (session) => {
            const added = addSambungKataBots(
              session,
              cmd.count,
              this.services.nowFn(),
            );
            this.store.set(groupJid, added.session);
            return added;
          });
          await this.services.enqueueText(
            groupJid,
            res.addedNames.length > 0
              ? `🤖 Ditambahkan: *${res.addedNames.join(', ')}*\n\n${formatSambungKataLobby(res.session, prefix)}`
              : '⚠️ Lobi sudah penuh, tidak bisa menambah bot lagi.',
          );
          return true;
        }

        case 'delbot': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
            await this.services.enqueueText(
              groupJid,
              '🚫 Hanya Host meja atau Admin Grup yang dapat menghapus Bot AI.',
            );
            return true;
          }
          const res = await this.store.withLock(groupJid, (session) => {
            const removed = removeSambungKataBot(
              session,
              this.services.nowFn(),
            );
            this.store.set(groupJid, removed.session);
            return removed;
          });
          await this.services.enqueueText(
            groupJid,
            res.removedName
              ? `🤖 *${res.removedName}* dihapus dari lobi.\n\n${formatSambungKataLobby(res.session, prefix)}`
              : 'ℹ️ Tidak ada Bot AI di lobi Sambung Kata.',
          );
          return true;
        }

        case 'start': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
            await this.services.enqueueText(
              groupJid,
              '🚫 Hanya Host meja atau Admin Grup yang dapat memulai permainan.',
            );
            return true;
          }

          const started = await this.store.withLock(groupJid, (session) => {
            this.store.clearTimer(groupJid, 'lobby');
            const next = startSambungKataGame(
              session,
              this.rng,
              this.services.nowFn(),
            );
            this.store.set(groupJid, next);
            return next;
          });

          const firstPlayer = getCurrentPlayer(started);
          await this.services.enqueueText(
            groupJid,
            formatSambungKataStart(started, prefix),
            firstPlayer && !firstPlayer.isBot ? [firstPlayer.jid] : undefined,
          );
          this.scheduleTurnOrBot(groupJid);
          return true;
        }

        case 'stop': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
            await this.services.enqueueText(
              groupJid,
              '🚫 Hanya Host meja atau Admin Grup yang dapat menghentikan Sambung Kata.',
            );
            return true;
          }
          await this.store.deleteWithLock(groupJid);
          await this.services.enqueueText(
            groupJid,
            '🛑 *Sambung Kata Dihentikan.* Sesi telah ditutup.',
          );
          return true;
        }

        case 'status': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.phase === 'LOBBY') {
            await this.services.enqueueText(
              groupJid,
              formatSambungKataLobby(current, prefix),
            );
          } else {
            await this.services.enqueueText(
              groupJid,
              formatSambungKataStatus(current),
            );
          }
          return true;
        }

        case 'rule':
          return this.handleRuleCommand(ctx, cmd.args);

        case 'submit_word': {
          const snapshot = this.store.get(groupJid);
          if (!snapshot || snapshot.phase !== 'PLAYING') {
            return !cmd.isDirect;
          }

          const expectedTurn = snapshot.turnNumber;
          const check = precheckSambungWord(snapshot, ctx.senderJid, cmd.word);

          if (!check.ok) {
            // If a non-turn player sends a direct `.word`, ignore quietly unless explicit `.kata`
            if (
              cmd.isDirect &&
              (check.reason === 'NOT_YOUR_TURN' ||
                check.reason === 'PLAYER_ELIMINATED')
            ) {
              return true;
            }
            const current = getCurrentPlayer(snapshot);
            const reasonText =
              check.reason === 'NOT_YOUR_TURN'
                ? `⏳ Sabar, sekarang giliran *${current?.name ?? 'pemain lain'}*!`
                : check.reason === 'PLAYER_ELIMINATED'
                  ? 'ℹ️ Kamu sudah tereliminasi atau tidak ikut sesi ini.'
                  : check.reason === 'INVALID_FORMAT'
                    ? '❌ Masukkan 1 kata saja menggunakan huruf A–Z tanpa spasi/angka.'
                    : check.reason === 'TOO_SHORT'
                      ? `❌ Kata terlalu pendek! Minimal *${snapshot.rules.minWordLength} huruf*.`
                      : check.reason === 'WRONG_PREFIX'
                        ? `❌ Kata *"${cmd.word}"* harus diawali *${snapshot.requiredPrefix.toUpperCase()}*!`
                        : check.reason === 'ALREADY_USED'
                          ? `❌ Kata *"${cmd.word.toLowerCase()}"* sudah pernah dipakai! Coba kata lain.`
                          : `❌ *"${cmd.word}"* tidak terlihat seperti kata Bahasa Indonesia yang valid.`;
            await this.services.enqueueText(groupJid, reasonText);
            return true;
          }

          if (check.needsAiValidation && !isInLocalDictionary(check.normalizedWord)) {
            const verdict = await this.validateWordWithAi(check.normalizedWord);
            if (!verdict.valid) {
              // Ensure turn hasn't already moved on before messaging
              const latest = this.store.get(groupJid);
              if (latest && latest.turnNumber === expectedTurn) {
                const detail = verdict.reason ? ` (${verdict.reason})` : '';
                await this.services.enqueueText(
                  groupJid,
                  `❌ *"${check.normalizedWord}"* ditolak${detail}. Coba kata lain sebelum waktu habis!`,
                );
              }
              return true;
            }
          }

          const applied = await this.store.withLock(groupJid, (session) => {
            if (
              session.phase !== 'PLAYING' ||
              session.turnNumber !== expectedTurn
            ) {
              return null;
            }
            const res = applyValidSambungWord(
              session,
              ctx.senderJid,
              check.normalizedWord,
              this.services.nowFn(),
            );
            this.store.set(groupJid, res.session);
            return res;
          });

          if (!applied) return true;

          const nextPlayer = getCurrentPlayer(applied.session);
          await this.services.enqueueText(
            groupJid,
            formatSambungKataTurn(
              applied.session,
              {
                name: applied.player.name,
                isBot: false,
                word: check.normalizedWord,
                points: applied.pointsAwarded,
              },
              prefix,
            ),
            nextPlayer && !nextPlayer.isBot ? [nextPlayer.jid] : undefined,
          );
          this.scheduleTurnOrBot(groupJid);
          return true;
        }
      }
    } catch (err) {
      if (err instanceof SambungKataEngineError) {
        await this.services.enqueueText(
          groupJid,
          this.formatEngineError(err.code, prefix),
        );
        return true;
      }
      if (err instanceof SessionStoreError && err.code === 'SESSION_BUSY') {
        await this.services.enqueueText(
          groupJid,
          '⏳ Tunggu sebentar, giliran sebelumnya sedang diproses.',
        );
        return true;
      }
      this.services.onError?.('sambungKata.handleMessage', err);
      return true;
    }
  }

  async handleRuleCommand(
    ctx: BotIncomingContext,
    args: string[],
  ): Promise<boolean> {
    const prefix = this.services.getPrefix();
    const chatJid = ctx.chatJid;
    const session = this.store.get(chatJid);
    const currentRules = session
      ? getEffectiveSambungKataRules(session)
      : this.getSavedRules(chatJid);

    if (args.length === 0) {
      await this.services.enqueueText(
        chatJid,
        formatSambungKataRulesMessage(currentRules, prefix),
      );
      return true;
    }

    if (session && session.phase !== 'LOBBY') {
      await this.services.enqueueText(
        chatJid,
        '⚠️ Aturan Sambung Kata hanya bisa diubah di lobi atau sebelum game dimulai.',
      );
      return true;
    }

    if (session) {
      if (session.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
        await this.services.enqueueText(
          chatJid,
          '🚫 Hanya Host meja atau Admin Grup yang dapat mengubah aturan Sambung Kata.',
        );
        return true;
      }
    } else if (ctx.isGroup && !ctx.isGroupAdmin) {
      await this.services.enqueueText(
        chatJid,
        '🚫 Hanya Admin Grup yang dapat mengubah aturan default Sambung Kata di grup ini.',
      );
      return true;
    }

    const key = args[0].toLowerCase();
    const val = args[1]?.toLowerCase();
    let nextRules: SambungKataRules | null = null;

    if (key === 'reset' || key === 'default' || key === 'standar') {
      nextRules = { ...DEFAULT_SAMBUNG_KATA_RULES };
    } else if (key === 'lives' || key === 'nyawa' || key === 'hp') {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 1 || n > 5) {
        await this.services.enqueueText(
          chatJid,
          `❓ Jumlah nyawa harus antara *1 sampai 5*. Contoh: \`${prefix}rule sambungkata lives 3\``,
        );
        return true;
      }
      nextRules = updateSambungKataRules(currentRules, { lives: n });
    } else if (key === 'timer' || key === 'waktu') {
      const sec = Number(val);
      if (!Number.isInteger(sec) || sec < 10 || sec > 60) {
        await this.services.enqueueText(
          chatJid,
          `❓ Waktu per giliran harus antara *10 sampai 60 detik*. Contoh: \`${prefix}rule sambungkata timer 30\``,
        );
        return true;
      }
      nextRules = updateSambungKataRules(currentRules, { turnTimeoutSec: sec });
    } else if (key === 'mode' || key === 'chain' || key === 'sambung') {
      if (val === '1' || val === '1huruf' || val === 'huruf') {
        nextRules = updateSambungKataRules(currentRules, { chainMode: '1huruf' });
      } else if (val === '2' || val === '2huruf') {
        nextRules = updateSambungKataRules(currentRules, { chainMode: '2huruf' });
      } else {
        await this.services.enqueueText(
          chatJid,
          `❓ Nilai \`mode\` tidak valid. Pilih: \`1huruf\` atau \`2huruf\`. Contoh: \`${prefix}rule sambungkata mode 2huruf\``,
        );
        return true;
      }
    } else if (key === 'min' || key === 'panjang' || key === 'minlen') {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 2 || n > 6) {
        await this.services.enqueueText(
          chatJid,
          `❓ Panjang minimal kata harus antara *2 sampai 6 huruf*. Contoh: \`${prefix}rule sambungkata min 4\``,
        );
        return true;
      }
      nextRules = updateSambungKataRules(currentRules, { minWordLength: n });
    } else if (key === 'validasi' || key === 'validation' || key === 'kamus') {
      if (val === 'ketat' || val === 'strict' || val === 'ai') {
        nextRules = updateSambungKataRules(currentRules, { validation: 'ketat' });
      } else if (val === 'santai' || val === 'bebas' || val === 'loose') {
        nextRules = updateSambungKataRules(currentRules, { validation: 'santai' });
      } else {
        await this.services.enqueueText(
          chatJid,
          `❓ Nilai \`validasi\` tidak valid. Pilih: \`ketat\` atau \`santai\`. Contoh: \`${prefix}rule sambungkata validasi santai\``,
        );
        return true;
      }
    } else {
      await this.services.enqueueText(
        chatJid,
        `❓ Opsi aturan Sambung Kata tidak dikenal: \`${args[0]}\`.\n\n${formatSambungKataRulesMessage(currentRules, prefix)}`,
      );
      return true;
    }

    if (session) {
      await this.store.withLock(chatJid, (s) => {
        if (s.phase !== 'LOBBY') return;
        const updated: SambungKataSession = {
          ...s,
          rules: nextRules!,
          players: s.players.map((p) => ({
            ...p,
            lives: nextRules!.lives,
            maxLives: nextRules!.lives,
          })),
          updatedAt: this.services.nowFn(),
        };
        this.store.set(chatJid, updated);
      });
    }

    this.saveRules(chatJid, nextRules);
    await this.services.enqueueText(
      chatJid,
      `✅ Aturan Sambung Kata diperbarui!\n\n${formatSambungKataRulesMessage(nextRules, prefix)}`,
    );
    return true;
  }
}
