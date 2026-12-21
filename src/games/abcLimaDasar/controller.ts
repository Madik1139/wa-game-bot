import type { BotIncomingContext, BotServices } from '../../core/botServices.js';
import type { GameModule } from '../../core/gameModule.js';
import { GameRulesCache } from '../../core/rulesCache.js';
import { SessionStore, SessionStoreError } from '../../core/sessionStore.js';
import { isAbcStartCommand, parseAbcCommand } from './commands.js';
import {
  ABC_MAX_FINGERS,
  ABC_MIN_FINGERS,
  ABC_MIN_PLAYERS,
  ABC_UNIQUE_POINTS,
  AbcEngineError,
  addAbcBots,
  applyAbcRoundResults,
  beginNextAbcRound,
  checkLocalCategoryAnswer,
  createAbcLobby,
  DEFAULT_ABC_RULES,
  getAbcStandings,
  getEffectiveAbcRules,
  joinAbcLobby,
  leaveAbcLobby,
  pickLocalBotAbcAnswer,
  removeAbcBot,
  resolveAbcFingerPhase,
  scoreAbcRoundSubmissions,
  startAbcGame,
  submitAbcAnswer,
  submitAbcFinger,
  updateAbcRules,
} from './engine.js';
import {
  ABC_BOT_ANSWER_SYSTEM_INSTRUCTION,
  ABC_VALIDATE_SYSTEM_INSTRUCTION,
  buildAbcBatchValidationPrompt,
  buildAbcBotAnswerPrompt,
  parseAbcBatchValidationJson,
  parseAbcBotAnswerResponse,
} from './prompts.js';
import {
  formatAbcFingerPhase,
  formatAbcFingerRevealAndPrompt,
  formatAbcGameOver,
  formatAbcHelp,
  formatAbcLobby,
  formatAbcRandomLetterPrompt,
  formatAbcRebutanWin,
  formatAbcRoundSummary,
  formatAbcRulesMessage,
} from './templates.js';
import type {
  AbcEvaluatedAnswer,
  AbcRoundSubmission,
  AbcRules,
  AbcSession,
} from './types.js';

export interface AbcLimaDasarControllerOptions {
  lobbyTimeoutMs?: number;
  fingerTimeoutMs?: number;
  answerTimeoutMs?: number;
  nextRoundDelayMs?: number;
  rng?: () => number;
}

const DEFAULT_LOBBY_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_NEXT_ROUND_DELAY_MS = 3_000;

/**
 * Isolated GameModule controller for ABC 5 Dasar (with finger-sum A–Z letter picker).
 */
export class AbcLimaDasarController implements GameModule {
  readonly id = 'abc_lima_dasar';
  readonly displayName = 'ABC 5 Dasar';
  readonly aliases = ['abc', 'abc5dasar', '5dasar'] as const;

  private readonly services: BotServices;
  private readonly store = new SessionStore<AbcSession>();
  private readonly rulesCache: GameRulesCache<AbcRules>;
  private readonly finalizingRounds = new Set<string>();
  private readonly lobbyTimeoutMs: number;
  private readonly fingerTimeoutMsOverride?: number;
  private readonly answerTimeoutMsOverride?: number;
  private readonly nextRoundDelayMs: number;
  private readonly rng: () => number;

  constructor(
    services: BotServices,
    options: AbcLimaDasarControllerOptions = {},
  ) {
    this.services = services;
    this.lobbyTimeoutMs = options.lobbyTimeoutMs ?? DEFAULT_LOBBY_TIMEOUT_MS;
    this.fingerTimeoutMsOverride = options.fingerTimeoutMs;
    this.answerTimeoutMsOverride = options.answerTimeoutMs;
    this.nextRoundDelayMs =
      options.nextRoundDelayMs ?? DEFAULT_NEXT_ROUND_DELAY_MS;
    this.rng = options.rng ?? Math.random;
    this.rulesCache = new GameRulesCache(
      this.id,
      DEFAULT_ABC_RULES,
      (base, patch) => getEffectiveAbcRules({ rules: { ...base, ...patch } }),
      () => this.services.stats,
    );
  }

  private getSavedRules(chatJid: string): AbcRules {
    return this.rulesCache.get(chatJid);
  }

  private saveRules(chatJid: string, rules: AbcRules): void {
    this.rulesCache.save(chatJid, rules);
  }

  private getFingerTimeoutMs(session: AbcSession): number {
    return (
      this.fingerTimeoutMsOverride ??
      getEffectiveAbcRules(session).fingerTimeoutSec * 1000
    );
  }

  private getAnswerTimeoutMs(session: AbcSession): number {
    return (
      this.answerTimeoutMsOverride ??
      getEffectiveAbcRules(session).answerTimeoutSec * 1000
    );
  }

  hasActiveSession(chatJid: string): boolean {
    return this.store.has(chatJid);
  }

  isStartCommand(rawText: string, prefix: string): boolean {
    return isAbcStartCommand(rawText, prefix);
  }

  private findDmFingerSession(
    senderJid: string,
  ): [string, AbcSession] | undefined {
    const active = this.store
      .list()
      .filter(
        ([, s]) =>
          s.phase === 'FINGER_PHASE' &&
          s.players.some((p) => p.jid === senderJid),
      );
    if (active.length === 0) return undefined;
    return (
      active.find(([, s]) => s.fingers[senderJid] === undefined) ?? active[0]
    );
  }

  canHandleDmCommand(ctx: BotIncomingContext, prefix: string): boolean {
    if (ctx.isGroup) return false;
    const cmd = parseAbcCommand(ctx.text, prefix, 'FINGER_PHASE');
    if (!cmd || cmd.type !== 'finger') return false;
    if (!cmd.isDirect) {
      // Explicit `.jari <n>` / `.angka <n>` in DM is always owned by ABC 5 Dasar
      return true;
    }
    // Direct `.1`..`.10` in DM is only consumed when the player is in an active FINGER_PHASE
    return Boolean(this.findDmFingerSession(ctx.senderJid));
  }

  getHelpText(prefix: string): string {
    return formatAbcHelp(prefix);
  }

  getAiContextSummary(chatJid: string): string | null {
    const session = this.store.get(chatJid);
    if (!session) return null;
    return [
      '[KONTEKS GAME AKTIF: ABC 5 DASAR]',
      `Fase: ${session.phase} | Ronde: ${session.currentRound}/${session.totalRounds}`,
      session.currentCategory
        ? `Kategori: ${session.currentCategory.label}${session.currentLetter ? ` | Huruf awal: ${session.currentLetter}` : ''}`
        : '',
      'Jangan membocorkan jawaban, angka jari rahasia pemain, atau membantu pemain menjawab ronde aktif.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  clearAll(): void {
    this.finalizingRounds.clear();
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
          '⌛ Lobi ABC 5 Dasar ditutup otomatis karena tidak dimulai dalam 5 menit.',
        );
      } catch (err) {
        if (!(err instanceof SessionStoreError)) {
          this.services.onError?.('abc.lobbyTimeout', err);
        }
      }
    });
  }

  private async announceRoundPhase(groupJid: string): Promise<void> {
    const session = this.store.get(groupJid);
    if (!session) return;
    const prefix = this.services.getPrefix();

    if (session.phase === 'FINGER_PHASE') {
      await this.services.enqueueText(
        groupJid,
        formatAbcFingerPhase(session, prefix),
      );
      const expectedRound = session.currentRound;
      this.store.setTimer(
        groupJid,
        'finger',
        this.getFingerTimeoutMs(session),
        async () => {
          await this.finalizeFingerPhase(groupJid, expectedRound);
        },
      );
      return;
    }

    if (session.phase === 'ANSWER_PHASE') {
      await this.services.enqueueText(
        groupJid,
        formatAbcRandomLetterPrompt(session, prefix),
      );
      this.scheduleAnswerPhaseTimers(groupJid, session);
    }
  }

  private scheduleAnswerPhaseTimers(
    groupJid: string,
    session: AbcSession,
  ): void {
    const expectedRound = session.currentRound;
    this.store.clearTimer(groupJid, 'answer');
    this.store.clearTimer(groupJid, 'botAnswer');

    this.store.setTimer(
      groupJid,
      'answer',
      this.getAnswerTimeoutMs(session),
      async () => {
        await this.finalizeAnswerPhase(groupJid, expectedRound);
      },
    );

    const hasBots = session.players.some((p) => p.isBot);
    if (hasBots) {
      // Bots submit answers shortly into the round (in rebutan mode give humans a fair window to type)
      const answerMs = this.getAnswerTimeoutMs(session);
      const delayMs =
        session.rules.scoringMode === 'rebutan'
          ? Math.max(
              this.services.botTurnDelayMs * 3,
              Math.min(Math.round(answerMs * 0.45), 12_000),
            )
          : this.services.botTurnDelayMs;
      this.store.setTimer(groupJid, 'botAnswer', delayMs, async () => {
        await this.submitBotAnswers(groupJid, expectedRound);
      });
    }
  }

  private async finalizeFingerPhase(
    groupJid: string,
    expectedRound: number,
  ): Promise<void> {
    const prefix = this.services.getPrefix();
    try {
      const resolved = await this.store.withLock(groupJid, (session) => {
        if (
          session.phase !== 'FINGER_PHASE' ||
          session.currentRound !== expectedRound
        ) {
          return null;
        }
        this.store.clearTimer(groupJid, 'finger');
        const res = resolveAbcFingerPhase(
          session,
          this.rng,
          this.services.nowFn(),
        );
        this.store.set(groupJid, res.session);
        return res;
      });

      if (!resolved) return;

      await this.services.enqueueText(
        groupJid,
        formatAbcFingerRevealAndPrompt(
          resolved.session,
          resolved.fingerEntries,
          resolved.totalFingers,
          resolved.usedRandomFallback,
          prefix,
        ),
      );
      this.scheduleAnswerPhaseTimers(groupJid, resolved.session);
    } catch (err) {
      if (!(err instanceof SessionStoreError)) {
        this.services.onError?.('abc.fingerFinalize', err);
      }
    }
  }

  private async pickBotAnswer(
    categoryId: string,
    categoryLabel: string,
    letter: string,
  ): Promise<string | null> {
    const local = pickLocalBotAbcAnswer(categoryId, letter, this.rng);
    if (local) return local;

    if (this.services.aiClient?.generate) {
      try {
        const raw = await this.services.aiClient.generate({
          systemInstruction: ABC_BOT_ANSWER_SYSTEM_INSTRUCTION,
          prompt: buildAbcBotAnswerPrompt(categoryLabel, letter),
          maxOutputTokens: 30,
          temperature: 0.7,
        });
        return parseAbcBotAnswerResponse(raw, letter);
      } catch (err) {
        this.services.onError?.('abc.botAnswer', err);
      }
    }
    return null;
  }

  private async submitBotAnswers(
    groupJid: string,
    expectedRound: number,
  ): Promise<void> {
    const snapshot = this.store.get(groupJid);
    if (
      !snapshot ||
      snapshot.phase !== 'ANSWER_PHASE' ||
      snapshot.currentRound !== expectedRound ||
      !snapshot.currentCategory
    ) {
      return;
    }

    const bots = snapshot.players.filter(
      (p) => p.isBot && !snapshot.submissions[p.jid],
    );
    if (bots.length === 0) return;

    const category = snapshot.currentCategory;
    const letter = snapshot.currentLetter;

    const botAnswers: Array<{ jid: string; name: string; answer: string }> = [];
    for (const bot of bots) {
      const answer = await this.pickBotAnswer(
        category.id,
        category.label,
        letter,
      );
      if (answer) {
        botAnswers.push({ jid: bot.jid, name: bot.name, answer });
      }
    }
    if (botAnswers.length === 0) return;

    try {
      if (snapshot.rules.scoringMode === 'rebutan') {
        const first = botAnswers[0];
        const rebutanRes = await this.store.withLock(groupJid, (session) => {
          if (
            session.phase !== 'ANSWER_PHASE' ||
            session.currentRound !== expectedRound
          ) {
            return null;
          }
          this.store.clearTimer(groupJid, 'answer');
          this.store.clearTimer(groupJid, 'botAnswer');
          const evaluated: AbcEvaluatedAnswer[] = [
            {
              playerJid: first.jid,
              playerName: first.name,
              isBot: true,
              answer: first.answer,
              valid: true,
              unique: true,
              points: ABC_UNIQUE_POINTS,
            },
          ];
          const applied = applyAbcRoundResults(
            session,
            evaluated,
            this.services.nowFn(),
          );
          if (applied.finished) {
            this.store.delete(groupJid);
          } else {
            this.store.set(groupJid, applied.session);
          }
          return applied;
        });

        if (!rebutanRes) return;
        await this.services.enqueueText(
          groupJid,
          formatAbcRebutanWin(
            rebutanRes.session,
            `🤖 ${first.name}`,
            first.answer,
            ABC_UNIQUE_POINTS,
            !rebutanRes.finished,
          ),
        );
        await this.scheduleNextRoundOrFinish(
          groupJid,
          rebutanRes.session,
          rebutanRes.finished,
        );
        return;
      }

      await this.store.withLock(groupJid, (session) => {
        if (
          session.phase !== 'ANSWER_PHASE' ||
          session.currentRound !== expectedRound
        ) {
          return;
        }
        let current = session;
        for (const item of botAnswers) {
          if (current.submissions[item.jid]) continue;
          try {
            const sub = submitAbcAnswer(
              current,
              item.jid,
              item.answer,
              this.services.nowFn(),
            );
            current = sub.session;
          } catch {
            // Skip invalid bot answer safely
          }
        }
        this.store.set(groupJid, current);
      });
    } catch (err) {
      if (!(err instanceof SessionStoreError)) {
        this.services.onError?.('abc.submitBotAnswers', err);
      }
    }
  }

  private async validateSubmissions(
    categoryId: string,
    categoryLabel: string,
    letter: string,
    submissions: readonly AbcRoundSubmission[],
  ): Promise<Record<string, { valid: boolean; reason?: string }>> {
    const verdicts: Record<string, { valid: boolean; reason?: string }> = {};
    const needAi: Array<{ id: string; answer: string }> = [];

    for (const sub of submissions) {
      if (checkLocalCategoryAnswer(categoryId, sub.normalizedAnswer)) {
        verdicts[sub.playerJid] = { valid: true };
      } else {
        needAi.push({ id: sub.playerJid, answer: sub.rawAnswer });
      }
    }

    if (needAi.length > 0 && this.services.aiClient?.generate) {
      try {
        const raw = await this.services.aiClient.generate({
          systemInstruction: ABC_VALIDATE_SYSTEM_INSTRUCTION,
          prompt: buildAbcBatchValidationPrompt(categoryLabel, letter, needAi),
          maxOutputTokens: Math.min(400, needAi.length * 60 + 80),
          temperature: 0.1,
        });
        const parsed = parseAbcBatchValidationJson(raw);
        if (parsed) {
          for (const entry of needAi) {
            if (parsed[entry.id]) {
              verdicts[entry.id] = parsed[entry.id];
            }
          }
        }
      } catch (err) {
        this.services.onError?.('abc.validateSubmissions', err);
      }
    }

    // Fallback when AI is unavailable or omitted an entry: accept well-formed answers starting with the letter
    for (const entry of needAi) {
      if (!verdicts[entry.id]) {
        verdicts[entry.id] = { valid: true };
      }
    }

    return verdicts;
  }

  private async finalizeAnswerPhase(
    groupJid: string,
    expectedRound: number,
  ): Promise<void> {
    const finalizeKey = `${groupJid}:${expectedRound}`;
    if (this.finalizingRounds.has(finalizeKey)) {
      return;
    }
    const snapshot = this.store.get(groupJid);
    if (
      !snapshot ||
      snapshot.phase !== 'ANSWER_PHASE' ||
      snapshot.currentRound !== expectedRound ||
      !snapshot.currentCategory
    ) {
      return;
    }

    this.finalizingRounds.add(finalizeKey);
    try {
      // Ensure any bots that haven't answered yet contribute before scoring (in 'unik' mode)
      if (snapshot.rules.scoringMode === 'unik') {
        const pendingBots = snapshot.players.filter(
          (p) => p.isBot && !snapshot.submissions[p.jid],
        );
        if (pendingBots.length > 0) {
          await this.submitBotAnswers(groupJid, expectedRound);
        }
      }

      const latestBeforeEval = this.store.get(groupJid);
      if (
        !latestBeforeEval ||
        latestBeforeEval.phase !== 'ANSWER_PHASE' ||
        latestBeforeEval.currentRound !== expectedRound ||
        !latestBeforeEval.currentCategory
      ) {
        return;
      }

      const submissions = Object.values(latestBeforeEval.submissions);
      const verdicts =
        submissions.length > 0
          ? await this.validateSubmissions(
              latestBeforeEval.currentCategory.id,
              latestBeforeEval.currentCategory.label,
              latestBeforeEval.currentLetter,
              submissions,
            )
          : {};

      const evaluated = scoreAbcRoundSubmissions(submissions, verdicts);

      const applied = await this.store.withLock(groupJid, (session) => {
        if (
          session.phase !== 'ANSWER_PHASE' ||
          session.currentRound !== expectedRound
        ) {
          return null;
        }
        this.store.clearTimer(groupJid, 'answer');
        this.store.clearTimer(groupJid, 'botAnswer');
        const res = applyAbcRoundResults(
          session,
          evaluated,
          this.services.nowFn(),
        );
        if (res.finished) {
          this.store.delete(groupJid);
        } else {
          this.store.set(groupJid, res.session);
        }
        return res;
      });

      if (!applied) return;

      await this.services.enqueueText(
        groupJid,
        formatAbcRoundSummary(
          applied.session,
          evaluated,
          !applied.finished,
        ),
      );
      await this.scheduleNextRoundOrFinish(
        groupJid,
        applied.session,
        applied.finished,
      );
    } catch (err) {
      if (!(err instanceof SessionStoreError)) {
        this.services.onError?.('abc.finalizeAnswer', err);
      }
    } finally {
      this.finalizingRounds.delete(finalizeKey);
    }
  }

  private async scheduleNextRoundOrFinish(
    groupJid: string,
    session: AbcSession,
    finished: boolean,
  ): Promise<void> {
    const prefix = this.services.getPrefix();
    if (finished) {
      this.recordStats(session);
      await this.services.enqueueText(
        groupJid,
        formatAbcGameOver(session, false, prefix),
      );
      return;
    }

    const expectedRound = session.currentRound;
    this.store.setTimer(groupJid, 'nextRound', this.nextRoundDelayMs, async () => {
      try {
        const nextSession = await this.store.withLock(groupJid, (current) => {
          if (
            current.phase !== 'BETWEEN_ROUNDS' ||
            current.currentRound !== expectedRound
          ) {
            return null;
          }
          const advanced = beginNextAbcRound(
            current,
            this.rng,
            this.services.nowFn(),
          );
          if (advanced.phase === 'FINISHED') {
            this.store.delete(groupJid);
          } else {
            this.store.set(groupJid, advanced);
          }
          return advanced;
        });

        if (!nextSession) return;
        if (nextSession.phase === 'FINISHED') {
          this.recordStats(nextSession);
          await this.services.enqueueText(
            groupJid,
            formatAbcGameOver(nextSession, false, prefix),
          );
          return;
        }

        await this.announceRoundPhase(groupJid);
      } catch (err) {
        if (!(err instanceof SessionStoreError)) {
          this.services.onError?.('abc.nextRound', err);
        }
      }
    });
  }

  private recordStats(session: AbcSession): void {
    if (!this.services.stats) return;
    const humanPlayers = session.players.filter((p) => !p.isBot);
    // Prevent solo vs Bot farming from polluting leaderboard
    if (humanPlayers.length < 2) return;

    const standings = getAbcStandings(session);
    const topScore = standings[0]?.score ?? 0;

    try {
      this.services.stats.recordMinigameResult({
        gameType: this.id,
        participants: humanPlayers.map((p) => ({
          jid: p.jid,
          name: p.name,
          isWinner: topScore > 0 && p.score === topScore,
          points: p.score,
        })),
        endedAt: this.services.nowFn(),
      });
    } catch (err) {
      this.services.onError?.('abc.stats', err);
    }
  }

  private formatEngineError(
    code: AbcEngineError['code'],
    session: AbcSession | undefined,
    prefix: string,
  ): string {
    switch (code) {
      case 'ALREADY_JOINED':
        return 'ℹ️ Kamu sudah bergabung di lobi ABC 5 Dasar.';
      case 'ROOM_FULL':
        return '🚫 Lobi ABC 5 Dasar sudah penuh (maksimal 10 pemain).';
      case 'NOT_ENOUGH_PLAYERS':
        return `⚠️ Minimal *${ABC_MIN_PLAYERS} pemain* untuk memulai ABC 5 Dasar. Ajak teman atau ketik \`${prefix}addbot\`.`;
      case 'PLAYER_NOT_FOUND':
        return 'ℹ️ Kamu belum terdaftar di permainan ABC 5 Dasar ini.';
      case 'INVALID_FINGER_COUNT':
        return `❓ Pilih jumlah jari antara *${ABC_MIN_FINGERS} sampai ${ABC_MAX_FINGERS}*. Contoh: \`${prefix}5\` atau \`${prefix}jari 7\`.`;
      case 'ALREADY_SUBMITTED_FINGER':
        return 'ℹ️ Jumlah jarimu untuk ronde ini sudah tercatat! Menunggu pemain lain.';
      case 'ALREADY_ANSWERED':
        return 'ℹ️ Jawabanmu untuk ronde ini sudah tercatat! Menunggu hasil ronde.';
      case 'INVALID_ANSWER_FORMAT':
        return '❌ Format jawaban tidak valid. Gunakan huruf A–Z saja (maksimal 3 kata).';
      case 'WRONG_INITIAL_LETTER':
        return `❌ Jawaban harus diawali huruf *${session?.currentLetter || '?'}*! Coba lagi sebelum waktu habis.`;
      default:
        return '⚠️ Perintah tidak berlaku pada fase permainan saat ini.';
    }
  }

  async handleMessage(ctx: BotIncomingContext): Promise<boolean> {
    const prefix = this.services.getPrefix();
    const existing = this.store.get(ctx.chatJid);
    const cmd = parseAbcCommand(
      ctx.text,
      prefix,
      ctx.isGroup ? existing?.phase : 'FINGER_PHASE',
    );
    if (!cmd) return false;

    if (!ctx.isGroup) {
      if (cmd.type === 'create') {
        await this.services.enqueueText(
          ctx.senderJid,
          `ℹ️ ABC 5 Dasar dimainkan di *grup WhatsApp* (minimal ${ABC_MIN_PLAYERS} pemain, bisa lawan Bot AI dengan \`${prefix}addbot\`). Buka lobi di grup dengan \`${prefix}abc\`!`,
        );
        return true;
      }

      if (cmd.type === 'finger') {
        const match = this.findDmFingerSession(ctx.senderJid);
        if (!match) {
          if (!cmd.isDirect) {
            await this.services.enqueueText(
              ctx.senderJid,
              'ℹ️ Kamu tidak sedang berada di fase hitung jari ABC 5 Dasar saat ini.',
            );
            return true;
          }
          return false;
        }

        const [targetGroupJid, targetSession] = match;
        const expectedRound = targetSession.currentRound;
        const groupLabel = targetSession.groupName || 'grup';

        try {
          const res = await this.store.withLock(targetGroupJid, (session) => {
            if (
              session.phase !== 'FINGER_PHASE' ||
              session.currentRound !== expectedRound
            ) {
              throw new AbcEngineError('INVALID_PHASE');
            }
            const submitted = submitAbcFinger(
              session,
              ctx.senderJid,
              cmd.count,
              this.services.nowFn(),
            );
            this.store.set(targetGroupJid, submitted.session);
            return submitted;
          });

          await this.services.enqueueText(
            ctx.senderJid,
            `✅ Rahasia tersimpan! Kamu menyetor *${cmd.count} jari* untuk Ronde ${expectedRound} (${groupLabel}).`,
          );

          if (res.allHumansSubmitted) {
            await this.finalizeFingerPhase(targetGroupJid, expectedRound);
          } else {
            const humans = res.session.players.filter((p) => !p.isBot);
            const doneCount = humans.filter(
              (h) => res.session.fingers[h.jid] !== undefined,
            ).length;
            await this.services.enqueueText(
              targetGroupJid,
              `✋ *${ctx.senderName}* sudah setor jari secara rahasia! (${doneCount}/${humans.length} pemain)`,
            );
          }
        } catch (err) {
          if (err instanceof AbcEngineError) {
            await this.services.enqueueText(
              ctx.senderJid,
              this.formatEngineError(
                err.code,
                this.store.get(targetGroupJid),
                prefix,
              ),
            );
            return true;
          }
          if (err instanceof SessionStoreError && err.code === 'SESSION_BUSY') {
            await this.services.enqueueText(
              ctx.senderJid,
              '⏳ Tunggu sebentar, ronde sedang diproses.',
            );
            return true;
          }
          this.services.onError?.('abc.dmFinger', err);
        }
        return true;
      }

      return false;
    }

    const groupJid = ctx.chatJid;

    if (cmd.type === 'create') {
      if (this.store.has(groupJid)) {
        await this.services.enqueueText(
          groupJid,
          'ℹ️ Sesi ABC 5 Dasar sudah aktif di grup ini.',
        );
        return true;
      }
      const lobby = createAbcLobby(
        groupJid,
        ctx.senderJid,
        ctx.senderName,
        cmd.rounds,
        this.services.nowFn(),
        this.getSavedRules(groupJid),
      );
      lobby.groupName = ctx.groupName;
      this.store.set(groupJid, lobby);
      this.scheduleLobbyTimeout(groupJid);
      await this.services.enqueueText(
        groupJid,
        formatAbcLobby(lobby, prefix),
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
            const next = joinAbcLobby(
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
            formatAbcLobby(updated, prefix),
            [ctx.senderJid],
          );
          return true;
        }

        case 'leave': {
          const snapshot = this.store.get(groupJid);
          if (!snapshot) return false;
          if (snapshot.phase !== 'LOBBY') {
            await this.services.enqueueText(
              groupJid,
              `ℹ️ Permainan ABC 5 Dasar sedang berjalan. Host atau Admin dapat menghentikannya dengan \`${prefix}stop\`.`,
            );
            return true;
          }
          const res = await this.store.withLock(groupJid, (session) => {
            const left = leaveAbcLobby(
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
              ? 'ℹ️ Semua pemain manusia keluar. Lobi ABC 5 Dasar ditutup.'
              : formatAbcLobby(res.session, prefix),
          );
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
            const added = addAbcBots(session, cmd.count, this.services.nowFn());
            this.store.set(groupJid, added.session);
            return added;
          });
          await this.services.enqueueText(
            groupJid,
            res.addedNames.length > 0
              ? `🤖 Ditambahkan: *${res.addedNames.join(', ')}*\n\n${formatAbcLobby(res.session, prefix)}`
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
            const removed = removeAbcBot(session, this.services.nowFn());
            this.store.set(groupJid, removed.session);
            return removed;
          });
          await this.services.enqueueText(
            groupJid,
            res.removedName
              ? `🤖 *${res.removedName}* dihapus dari lobi.\n\n${formatAbcLobby(res.session, prefix)}`
              : 'ℹ️ Tidak ada Bot AI di lobi ABC 5 Dasar.',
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
          await this.store.withLock(groupJid, (session) => {
            this.store.clearTimer(groupJid, 'lobby');
            const started = startAbcGame(
              session,
              this.rng,
              this.services.nowFn(),
            );
            this.store.set(groupJid, started);
          });
          await this.announceRoundPhase(groupJid);
          return true;
        }

        case 'stop': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
            await this.services.enqueueText(
              groupJid,
              '🚫 Hanya Host meja atau Admin Grup yang dapat menghentikan ABC 5 Dasar.',
            );
            return true;
          }
          const removed = await this.store.deleteWithLock(groupJid);
          if (!removed) return true;
          if (removed.phase === 'LOBBY') {
            await this.services.enqueueText(
              groupJid,
              '🛑 *ABC 5 Dasar Dihentikan.* Lobi telah ditutup.',
            );
          } else {
            await this.services.enqueueText(
              groupJid,
              formatAbcGameOver(removed, true, prefix),
            );
          }
          return true;
        }

        case 'skip': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
            await this.services.enqueueText(
              groupJid,
              '🚫 Hanya Host meja atau Admin Grup yang dapat melewati fase ini.',
            );
            return true;
          }
          if (current.phase === 'FINGER_PHASE') {
            await this.finalizeFingerPhase(groupJid, current.currentRound);
          } else if (current.phase === 'ANSWER_PHASE') {
            await this.finalizeAnswerPhase(groupJid, current.currentRound);
          }
          return true;
        }

        case 'status': {
          const current = this.store.get(groupJid);
          if (!current) return false;
          if (current.phase === 'LOBBY') {
            await this.services.enqueueText(
              groupJid,
              formatAbcLobby(current, prefix),
            );
          } else if (current.phase === 'FINGER_PHASE') {
            await this.services.enqueueText(
              groupJid,
              formatAbcFingerPhase(current, prefix),
            );
          } else {
            const cat = current.currentCategory;
            const standings = getAbcStandings(current)
              .map((p, i) => `${i + 1}. ${p.isBot ? `🤖 ${p.name}` : p.name}: ${p.score} poin`)
              .join('\n');
            await this.services.enqueueText(
              groupJid,
              [
                `🖐️ *STATUS ABC 5 DASAR — RONDE ${current.currentRound}/${current.totalRounds}*`,
                cat ? `📂 Kategori: ${cat.emoji} *${cat.label}*` : '',
                current.currentLetter ? `🔤 Huruf Awal: *${current.currentLetter}*` : '',
                '',
                standings,
              ]
                .filter(Boolean)
                .join('\n'),
            );
          }
          return true;
        }

        case 'rule':
          return this.handleRuleCommand(ctx, cmd.args);

        case 'finger': {
          const snapshot = this.store.get(groupJid);
          if (!snapshot || snapshot.phase !== 'FINGER_PHASE') {
            return !cmd.isDirect;
          }
          const expectedRound = snapshot.currentRound;
          const res = await this.store.withLock(groupJid, (session) => {
            const submitted = submitAbcFinger(
              session,
              ctx.senderJid,
              cmd.count,
              this.services.nowFn(),
            );
            this.store.set(groupJid, submitted.session);
            return submitted;
          });

          if (res.allHumansSubmitted) {
            await this.finalizeFingerPhase(groupJid, expectedRound);
          } else {
            const humans = res.session.players.filter((p) => !p.isBot);
            const doneCount = humans.filter(
              (h) => res.session.fingers[h.jid] !== undefined,
            ).length;
            await this.services.enqueueText(
              groupJid,
              `✋ *${ctx.senderName}* sudah setor jari! (${doneCount}/${humans.length} pemain)`,
            );
          }
          return true;
        }

        case 'answer': {
          const snapshot = this.store.get(groupJid);
          if (
            !snapshot ||
            snapshot.phase !== 'ANSWER_PHASE' ||
            !snapshot.currentCategory
          ) {
            return !cmd.isDirect;
          }

          const expectedRound = snapshot.currentRound;
          const category = snapshot.currentCategory;
          const letter = snapshot.currentLetter;

          if (snapshot.rules.scoringMode === 'rebutan') {
            // Pre-validate format & initial letter via pure helper before AI check
            const tempCheck = submitAbcAnswer(
              snapshot,
              ctx.senderJid,
              cmd.text,
              this.services.nowFn(),
            );
            const verdicts = await this.validateSubmissions(
              category.id,
              category.label,
              letter,
              [tempCheck.submission],
            );
            const verdict = verdicts[ctx.senderJid];
            if (!verdict?.valid) {
              const detail = verdict?.reason ? ` (${verdict.reason})` : '';
              await this.services.enqueueText(
                groupJid,
                `❌ *"${cmd.text}"* tidak sesuai kategori *${category.label}*${detail}. Coba kata lain!`,
              );
              return true;
            }

            const applied = await this.store.withLock(groupJid, (session) => {
              if (
                session.phase !== 'ANSWER_PHASE' ||
                session.currentRound !== expectedRound
              ) {
                return null;
              }
              this.store.clearTimer(groupJid, 'answer');
              this.store.clearTimer(groupJid, 'botAnswer');
              const evaluated: AbcEvaluatedAnswer[] = [
                {
                  playerJid: ctx.senderJid,
                  playerName: ctx.senderName,
                  isBot: false,
                  answer: cmd.text.trim(),
                  valid: true,
                  unique: true,
                  points: ABC_UNIQUE_POINTS,
                },
              ];
              const res = applyAbcRoundResults(
                session,
                evaluated,
                this.services.nowFn(),
              );
              if (res.finished) {
                this.store.delete(groupJid);
              } else {
                this.store.set(groupJid, res.session);
              }
              return res;
            });

            if (!applied) return true;
            await this.services.enqueueText(
              groupJid,
              formatAbcRebutanWin(
                applied.session,
                ctx.senderName,
                cmd.text.trim(),
                ABC_UNIQUE_POINTS,
                !applied.finished,
              ),
              [ctx.senderJid],
            );
            await this.scheduleNextRoundOrFinish(
              groupJid,
              applied.session,
              applied.finished,
            );
            return true;
          }

          // 'unik' scoring mode: record answer and finalize once all humans answered or timer expires
          const subRes = await this.store.withLock(groupJid, (session) => {
            const submitted = submitAbcAnswer(
              session,
              ctx.senderJid,
              cmd.text,
              this.services.nowFn(),
            );
            this.store.set(groupJid, submitted.session);
            return submitted;
          });

          if (subRes.allHumansAnswered) {
            await this.finalizeAnswerPhase(groupJid, expectedRound);
          } else {
            const humans = subRes.session.players.filter((p) => !p.isBot);
            const doneCount = humans.filter((h) =>
              Boolean(subRes.session.submissions[h.jid]),
            ).length;
            await this.services.enqueueText(
              groupJid,
              `📩 Jawaban *${ctx.senderName}* tercatat (${doneCount}/${humans.length} pemain).`,
            );
          }
          return true;
        }
      }
    } catch (err) {
      if (err instanceof AbcEngineError) {
        await this.services.enqueueText(
          groupJid,
          this.formatEngineError(err.code, this.store.get(groupJid), prefix),
        );
        return true;
      }
      if (err instanceof SessionStoreError && err.code === 'SESSION_BUSY') {
        await this.services.enqueueText(
          groupJid,
          '⏳ Tunggu sebentar, ronde sedang diproses.',
        );
        return true;
      }
      this.services.onError?.('abc.handleMessage', err);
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
      ? getEffectiveAbcRules(session)
      : this.getSavedRules(chatJid);

    if (args.length === 0) {
      await this.services.enqueueText(
        chatJid,
        formatAbcRulesMessage(currentRules, prefix),
      );
      return true;
    }

    if (session && session.phase !== 'LOBBY') {
      await this.services.enqueueText(
        chatJid,
        '⚠️ Aturan ABC 5 Dasar hanya bisa diubah di lobi atau sebelum game dimulai.',
      );
      return true;
    }

    if (session) {
      if (session.hostJid !== ctx.senderJid && !ctx.isGroupAdmin) {
        await this.services.enqueueText(
          chatJid,
          '🚫 Hanya Host meja atau Admin Grup yang dapat mengubah aturan ABC 5 Dasar.',
        );
        return true;
      }
    } else if (ctx.isGroup && !ctx.isGroupAdmin) {
      await this.services.enqueueText(
        chatJid,
        '🚫 Hanya Admin Grup yang dapat mengubah aturan default ABC 5 Dasar di grup ini.',
      );
      return true;
    }

    const key = args[0].toLowerCase();
    const val = args[1]?.toLowerCase();
    let nextRules: AbcRules | null = null;

    if (key === 'reset' || key === 'default' || key === 'standar') {
      nextRules = { ...DEFAULT_ABC_RULES };
    } else if (key === 'mode' || key === 'huruf' || key === 'letter') {
      if (val === 'jari' || val === 'hitung' || val === 'manual') {
        nextRules = updateAbcRules(currentRules, { letterMode: 'jari' });
      } else if (val === 'acak' || val === 'random' || val === 'otomatis') {
        nextRules = updateAbcRules(currentRules, { letterMode: 'acak' });
      } else {
        await this.services.enqueueText(
          chatJid,
          `❓ Nilai \`mode\` tidak valid. Pilih: \`jari\` atau \`acak\`. Contoh: \`${prefix}rule abc mode acak\``,
        );
        return true;
      }
    } else if (key === 'rounds' || key === 'ronde' || key === 'jumlah') {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 3 || n > 10) {
        await this.services.enqueueText(
          chatJid,
          `❓ Jumlah ronde harus antara *3 sampai 10*. Contoh: \`${prefix}rule abc rounds 7\``,
        );
        return true;
      }
      nextRules = updateAbcRules(currentRules, { rounds: n });
    } else if (key === 'jaritimer' || key === 'jariwaktu' || key === 'waktujari') {
      const sec = Number(val);
      if (!Number.isInteger(sec) || sec < 10 || sec > 45) {
        await this.services.enqueueText(
          chatJid,
          `❓ Waktu setor jari harus antara *10 sampai 45 detik*. Contoh: \`${prefix}rule abc jaritimer 25\``,
        );
        return true;
      }
      nextRules = updateAbcRules(currentRules, { fingerTimeoutSec: sec });
    } else if (key === 'timer' || key === 'waktu' || key === 'jawabtimer') {
      const sec = Number(val);
      if (!Number.isInteger(sec) || sec < 15 || sec > 60) {
        await this.services.enqueueText(
          chatJid,
          `❓ Waktu menjawab harus antara *15 sampai 60 detik*. Contoh: \`${prefix}rule abc timer 40\``,
        );
        return true;
      }
      nextRules = updateAbcRules(currentRules, { answerTimeoutSec: sec });
    } else if (key === 'skor' || key === 'score' || key === 'scoring') {
      if (val === 'unik' || val === 'semua' || val === 'all') {
        nextRules = updateAbcRules(currentRules, { scoringMode: 'unik' });
      } else if (val === 'rebutan' || val === 'cepat' || val === 'first') {
        nextRules = updateAbcRules(currentRules, { scoringMode: 'rebutan' });
      } else {
        await this.services.enqueueText(
          chatJid,
          `❓ Nilai \`skor\` tidak valid. Pilih: \`unik\` atau \`rebutan\`. Contoh: \`${prefix}rule abc skor rebutan\``,
        );
        return true;
      }
    } else {
      await this.services.enqueueText(
        chatJid,
        `❓ Opsi aturan ABC 5 Dasar tidak dikenal: \`${args[0]}\`.\n\n${formatAbcRulesMessage(currentRules, prefix)}`,
      );
      return true;
    }

    if (session) {
      await this.store.withLock(chatJid, (s) => {
        if (s.phase !== 'LOBBY') return;
        this.store.set(chatJid, {
          ...s,
          rules: nextRules!,
          totalRounds: nextRules!.rounds,
          updatedAt: this.services.nowFn(),
        });
      });
    }

    this.saveRules(chatJid, nextRules);
    await this.services.enqueueText(
      chatJid,
      `✅ Aturan ABC 5 Dasar diperbarui!\n\n${formatAbcRulesMessage(nextRules, prefix)}`,
    );
    return true;
  }
}
