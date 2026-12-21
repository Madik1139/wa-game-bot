import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BotIncomingContext, BotServices } from '../../../src/core/botServices.js';
import { AbcLimaDasarController } from '../../../src/games/abcLimaDasar/controller.js';
import { StatsRepository } from '../../../src/store/statsRepository.js';

function createHarness(options: {
  aiGenerate?: (opts: { systemInstruction: string; prompt: string }) => Promise<string>;
} = {}) {
  const sent: Array<{ jid: string; text: string }> = [];
  const stats = new StatsRepository(':memory:');
  const services: BotServices = {
    getPrefix: () => '.',
    enqueueText: vi.fn(async (jid, text) => {
      sent.push({ jid, text });
    }),
    safeEnqueueDm: vi.fn(async () => true),
    aiClient: options.aiGenerate
      ? {
          ask: vi.fn(async () => ''),
          generate: vi.fn(options.aiGenerate),
        }
      : undefined,
    stats,
    nowFn: () => 1_700_000_000_000,
    botTurnDelayMs: 5,
  };
  const controller = new AbcLimaDasarController(services, {
    fingerTimeoutMs: 2_000,
    answerTimeoutMs: 2_000,
    nextRoundDelayMs: 10,
    rng: () => 0.0,
  });
  return { sent, stats, controller };
}

function makeMsg(
  text: string,
  overrides: Partial<BotIncomingContext> = {},
): BotIncomingContext {
  return {
    chatJid: 'g-abc@g.us',
    senderJid: 'u1@s.whatsapp.net',
    senderName: 'Dika',
    text,
    isGroup: true,
    ...overrides,
  };
}

describe('AbcLimaDasarController', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs a complete 3-round jari-mode match with finger sum -> A-Z reveal -> scoring -> stats', async () => {
    vi.useFakeTimers();
    const aiGenerate = vi.fn(async () =>
      JSON.stringify({
        'u1@s.whatsapp.net': { valid: true },
        'u2@s.whatsapp.net': { valid: false, reason: 'bukan kategori ini' },
      }),
    );

    const { sent, stats, controller } = createHarness({ aiGenerate });

    await controller.handleMessage(makeMsg('.abc 3'));
    expect(sent[sent.length - 1].text).toContain('LOBI ABC 5 DASAR DIBUKA');

    await controller.handleMessage(
      makeMsg('.join', { senderJid: 'u2@s.whatsapp.net', senderName: 'Budi' }),
    );
    await controller.handleMessage(makeMsg('.start'));
    expect(sent[sent.length - 1].text).toContain('FASE HITUNG JARI');

    // Play all 3 rounds
    for (let round = 1; round <= 3; round++) {
      // Dika sends 1, Budi sends 12? No, max 10 -> 6 + 7 = 13 -> M
      await controller.handleMessage(makeMsg('.6'));
      await controller.handleMessage(
        makeMsg('.7', { senderJid: 'u2@s.whatsapp.net', senderName: 'Budi' }),
      );

      const revealMsg = sent[sent.length - 1].text;
      expect(revealMsg).toContain('Total:* *13 jari*');
      expect(revealMsg).toContain('HURUF AWAL:* *M*');

      // Both players answer with M-words (p1 unique valid, p2 rejected by AI if non-local)
      await controller.handleMessage(makeMsg('.manggisbaru'));
      await controller.handleMessage(
        makeMsg('.mejakayu', { senderJid: 'u2@s.whatsapp.net', senderName: 'Budi' }),
      );

      if (round < 3) {
        await vi.advanceTimersByTimeAsync(20);
      }
    }

    const finalMsg = sent[sent.length - 1].text;
    expect(finalMsg).toContain('ABC 5 DASAR SELESAI');
    expect(controller.hasActiveSession('g-abc@g.us')).toBe(false);

    const lb = stats.getMinigameLeaderboard('abc_lima_dasar', 10);
    expect(lb).toHaveLength(2);
    expect(lb[0].playerJid).toBe('u1@s.whatsapp.net');
    expect(lb[0].totalWins).toBe(1);
    expect(lb[0].totalPoints).toBe(300);

    controller.clearAll();
    stats.close();
  });

  it('supports acak mode and rebutan scoring via .rule', async () => {
    vi.useFakeTimers();
    const { sent, stats, controller } = createHarness();

    await controller.handleMessage(makeMsg('.abc 3'));
    await controller.handleMessage(makeMsg('.rule mode acak'));
    expect(sent[sent.length - 1].text).toContain('Acak Otomatis');

    await controller.handleMessage(makeMsg('.rule skor rebutan'));
    expect(sent[sent.length - 1].text).toContain('Rebutan tercepat');

    await controller.handleMessage(makeMsg('.addbot 1'));
    await controller.handleMessage(makeMsg('.start'));

    // Acak mode skips FINGER_PHASE and immediately announces HURUF AWAL
    const promptMsg = sent[sent.length - 1].text;
    expect(promptMsg).toContain('HURUF AWAL:');
    expect(promptMsg).toContain('Mode Rebutan');

    await controller.handleMessage(makeMsg('.stop'));
    expect(sent[sent.length - 1].text).toContain('ABC 5 DASAR DIHENTIKAN');

    controller.clearAll();
    stats.close();
  });

  it('supports secret DM finger submission without leaking count in group until all players submit', async () => {
    vi.useFakeTimers();
    const { sent, stats, controller } = createHarness();

    await controller.handleMessage(makeMsg('.abc 3'));
    await controller.handleMessage(
      makeMsg('.join', { senderJid: 'u2@s.whatsapp.net', senderName: 'Budi' }),
    );
    await controller.handleMessage(makeMsg('.start'));
    expect(sent[sent.length - 1].text).toContain('RAHASIA VIA DM');

    // Dika sends .6 via DM
    const dm1 = makeMsg('.6', {
      chatJid: 'u1@s.whatsapp.net',
      senderJid: 'u1@s.whatsapp.net',
      senderName: 'Dika',
      isGroup: false,
    });
    expect(controller.canHandleDmCommand(dm1, '.')).toBe(true);
    await controller.handleMessage(dm1);

    // DM confirms secret count, group notice does NOT leak "6"
    const dmReply = sent.find(
      (m) => m.jid === 'u1@s.whatsapp.net' && m.text.includes('6 jari'),
    );
    expect(dmReply).toBeTruthy();

    const groupNotice = sent[sent.length - 1];
    expect(groupNotice.jid).toBe('g-abc@g.us');
    expect(groupNotice.text).toContain('Dika* sudah setor jari secara rahasia');
    expect(groupNotice.text).not.toContain('6');

    // Budi sends .jari 7 via DM -> triggers simultaneous reveal of 6 + 7 = 13 -> M
    const dm2 = makeMsg('.jari 7', {
      chatJid: 'u2@s.whatsapp.net',
      senderJid: 'u2@s.whatsapp.net',
      senderName: 'Budi',
      isGroup: false,
    });
    expect(controller.canHandleDmCommand(dm2, '.')).toBe(true);
    await controller.handleMessage(dm2);

    const reveal = sent[sent.length - 1];
    expect(reveal.jid).toBe('g-abc@g.us');
    expect(reveal.text).toContain('Total:* *13 jari*');
    expect(reveal.text).toContain('HURUF AWAL:* *M*');

    // After leaving FINGER_PHASE, direct .5 in DM is no longer claimed by ABC
    expect(controller.canHandleDmCommand(dm1, '.')).toBe(false);

    await controller.handleMessage(makeMsg('.stop'));
    controller.clearAll();
    stats.close();
  });
});
