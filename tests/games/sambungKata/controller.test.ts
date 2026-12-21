import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BotIncomingContext, BotServices } from '../../../src/core/botServices.js';
import { SambungKataController } from '../../../src/games/sambungKata/controller.js';
import { StatsRepository } from '../../../src/store/statsRepository.js';

function createHarness(options: {
  aiGenerate?: (opts: { systemInstruction: string; prompt: string }) => Promise<string>;
  turnTimeoutMs?: number;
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
  const controller = new SambungKataController(services, {
    turnTimeoutMs: options.turnTimeoutMs ?? 5_000,
    rng: () => 0.0,
  });
  return { sent, stats, controller };
}

function makeMsg(
  text: string,
  overrides: Partial<BotIncomingContext> = {},
): BotIncomingContext {
  return {
    chatJid: 'g-sk@g.us',
    senderJid: 'u1@s.whatsapp.net',
    senderName: 'Dika',
    text,
    isGroup: true,
    ...overrides,
  };
}

describe('SambungKataController', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs a full multiplayer match with direct word input, AI validation, timeout elimination, and stats recording', async () => {
    vi.useFakeTimers();
    const aiGenerate = vi.fn(async ({ prompt }: { prompt: string }) => {
      if (prompt.includes('"asdfgh"')) {
        return JSON.stringify({ valid: false, reason: 'bukan kata baku' });
      }
      return JSON.stringify({ valid: true });
    });

    const { sent, stats, controller } = createHarness({
      aiGenerate,
      turnTimeoutMs: 1_000,
    });

    // Open lobby, set 1 life so timeout eliminates immediately
    await controller.handleMessage(makeMsg('.sambungkata'));
    expect(sent[sent.length - 1].text).toContain('LOBI SAMBUNG KATA DIBUKA');

    await controller.handleMessage(makeMsg('.rule lives 1'));
    expect(sent[sent.length - 1].text).toContain('1 nyawa');

    await controller.handleMessage(
      makeMsg('.join', { senderJid: 'u2@s.whatsapp.net', senderName: 'Budi' }),
    );
    await controller.handleMessage(makeMsg('.start'));

    const startMsg = sent[sent.length - 1].text;
    expect(startMsg).toContain('SAMBUNG KATA DIMULAI');

    // Determine who goes first and what required prefix is
    const firstIsBudi = startMsg.includes('@u2');
    const firstJid = firstIsBudi ? 'u2@s.whatsapp.net' : 'u1@s.whatsapp.net';
    const firstName = firstIsBudi ? 'Budi' : 'Dika';
    const secondJid = firstIsBudi ? 'u1@s.whatsapp.net' : 'u2@s.whatsapp.net';

    const prefixMatch = startMsg.match(/\*Awalan Wajib:\* \*([A-Z]+)\*/);
    const reqLetter = (prefixMatch?.[1] ?? 'L').toLowerCase();

    // First player submits a valid Indonesian word matching required prefix
    const validWordByLetter: Record<string, string> = {
      a: 'ayam',
      b: 'buku',
      c: 'cinta',
      d: 'daun',
      e: 'elang',
      g: 'gajah',
      h: 'hujan',
      i: 'ikan',
      j: 'jalan',
      k: 'kapal',
      l: 'laut',
      m: 'mangga',
      n: 'nanas',
      o: 'ombak',
      p: 'pulau',
      r: 'rumah',
      s: 'sawah',
      t: 'taman',
      u: 'udara',
      w: 'warna',
    };
    const playWord = validWordByLetter[reqLetter] ?? `${reqLetter}ampu`;

    await controller.handleMessage(
      makeMsg(`.${playWord}`, { senderJid: firstJid, senderName: firstName }),
    );
    expect(sent[sent.length - 1].text).toContain(`*${playWord.toUpperCase()}*`);

    // Second player lets turn timeout -> eliminated -> first player wins!
    await vi.advanceTimersByTimeAsync(1_200);

    const lastText = sent[sent.length - 1].text;
    expect(lastText).toContain('SAMBUNG KATA SELESAI');
    expect(controller.hasActiveSession('g-sk@g.us')).toBe(false);

    // Stats recorded for both human players
    const lb = stats.getMinigameLeaderboard('sambung_kata', 10);
    expect(lb).toHaveLength(2);
    expect(lb[0].playerJid).toBe(firstJid);
    expect(lb[0].totalWins).toBe(1);
    expect(lb[1].playerJid).toBe(secondJid);
    expect(lb[1].totalWins).toBe(0);

    controller.clearAll();
    stats.close();
  });

  it('supports Bot AI turns and rejects DM creation cleanly', async () => {
    vi.useFakeTimers();
    const { sent, stats, controller } = createHarness();

    await controller.handleMessage(
      makeMsg('.sk', { chatJid: 'u1@s.whatsapp.net', isGroup: false }),
    );
    expect(sent[sent.length - 1].text).toContain('grup WhatsApp');

    await controller.handleMessage(makeMsg('.sk'));
    await controller.handleMessage(makeMsg('.addbot 1'));
    expect(sent[sent.length - 1].text).toContain('Bot Kamus');

    await controller.handleMessage(makeMsg('.start'));
    await vi.advanceTimersByTimeAsync(50);

    // Stop cleanly
    await controller.handleMessage(makeMsg('.stop'));
    expect(sent[sent.length - 1].text).toContain('Sambung Kata Dihentikan');
    expect(controller.hasActiveSession('g-sk@g.us')).toBe(false);

    controller.clearAll();
    stats.close();
  });

  it('closes session cleanly when the last alive human surrenders leaving only bots', async () => {
    vi.useFakeTimers();
    const { sent, stats, controller } = createHarness();

    await controller.handleMessage(makeMsg('.sk'));
    await controller.handleMessage(makeMsg('.addbot 2'));
    await controller.handleMessage(makeMsg('.start'));
    expect(controller.hasActiveSession('g-sk@g.us')).toBe(true);

    await controller.handleMessage(makeMsg('.leave'));
    expect(controller.hasActiveSession('g-sk@g.us')).toBe(false);
    expect(sent[sent.length - 1].text).toContain('hanya tersisa Bot AI');

    controller.clearAll();
    stats.close();
  });
});
