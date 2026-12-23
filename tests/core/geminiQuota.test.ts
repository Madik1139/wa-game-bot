import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GeminiAiClient } from '../../src/adapter/aiClient.js';
import { IncomingRateLimiter, parseCommand } from '../../src/adapter/commandParser.js';
import { OutgoingQueue } from '../../src/adapter/outgoingQueue.js';
import { GameBotController } from '../../src/adapter/whatsapp.js';
import { AiAssistantService } from '../../src/core/aiAssistantService.js';
import { GameRegistry } from '../../src/core/gameRegistry.js';
import {
  formatWibDateTime,
  GeminiQuotaTracker,
  getNextQuotaResetAt,
  getQuotaDayKey,
} from '../../src/core/geminiQuota.js';
import { parseSambungKataCommand } from '../../src/games/sambungKata/commands.js';
import { StatsRepository } from '../../src/store/statsRepository.js';

function okResponse(text: string): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeController(extra: Partial<ConstructorParameters<typeof GameBotController>[0]> = {}) {
  const sent: Array<{ jid: string; text: string; mentions?: string[] }> = [];
  const controller = new GameBotController({
    transport: {
      async sendText(jid, text, mentions) {
        sent.push({ jid, text, mentions });
      },
      async sendSticker() {},
    },
    queue: new OutgoingQueue({ minDelayMs: 0, maxDelayMs: 0, sleep: async () => {} }),
    rateLimiter: new IncomingRateLimiter(0),
    ...extra,
  });
  return { controller, sent };
}

describe('Gemini quota time zone helpers', () => {
  it('uses America/Los_Angeles day boundaries and shows reset time in WIB (PST & PDT)', () => {
    // 2026-12-22 03:00 UTC = 2026-12-21 19:00 PST
    const winter = Date.UTC(2026, 11, 22, 3, 0, 0);
    expect(getQuotaDayKey(winter)).toBe('2026-12-21');
    const winterReset = getNextQuotaResetAt(winter);
    expect(winterReset).toBe(Date.UTC(2026, 11, 22, 8, 0, 0));
    expect(formatWibDateTime(winterReset)).toBe('15.00 WIB (Selasa, 22 Des)');

    // Summer (PDT, UTC-7): midnight LA = 07:00 UTC = 14.00 WIB
    const summer = Date.UTC(2026, 6, 10, 12, 0, 0);
    expect(getQuotaDayKey(summer)).toBe('2026-07-10');
    expect(formatWibDateTime(getNextQuotaResetAt(summer))).toBe('14.00 WIB (Sabtu, 11 Jul)');
  });
});

describe('GeminiQuotaTracker', () => {
  it('persists counters in SQLite across restarts and resets at LA midnight', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'quota-'));
    const dbPath = path.join(dir, 'stats.sqlite');
    let now = Date.UTC(2026, 11, 22, 3, 0, 0);
    try {
      const repo1 = new StatsRepository(dbPath);
      const t1 = new GeminiQuotaTracker({
        store: repo1,
        geminiDailyLimit: 100,
        chatDailyLimit: 5,
        nowFn: () => now,
      });
      t1.recordGeminiRequest();
      t1.recordGeminiRequest();
      expect(t1.tryConsumeChat()).toBe(true);
      repo1.close();

      // "Restart": new repository + tracker on the same file keeps today's usage
      const repo2 = new StatsRepository(dbPath);
      const t2 = new GeminiQuotaTracker({
        store: repo2,
        geminiDailyLimit: 100,
        chatDailyLimit: 5,
        nowFn: () => now,
      });
      const snap = t2.getSnapshot();
      expect(snap.geminiUsed).toBe(2);
      expect(snap.geminiRemaining).toBe(98);
      expect(snap.chatRemaining).toBe(4);
      t2.refundChat();
      expect(t2.getSnapshot().chatUsed).toBe(0);
      t2.refundChat();
      expect(t2.getSnapshot().chatUsed).toBe(0);

      // Still 2026-12-21 in LA at 07:59 UTC; resets at 08:00 UTC (midnight PST)
      now = Date.UTC(2026, 11, 22, 7, 59, 0);
      expect(t2.getGeminiUsed()).toBe(2);
      now = Date.UTC(2026, 11, 22, 8, 0, 0);
      expect(t2.getGeminiUsed()).toBe(0);
      repo2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces the .ai chat brake separately and flags Gemini exhaustion', () => {
    const t = new GeminiQuotaTracker({ geminiDailyLimit: 3, chatDailyLimit: 1 });
    expect(t.tryConsumeChat()).toBe(true);
    expect(t.tryConsumeChat()).toBe(false);
    expect(t.isGeminiExhausted()).toBe(false);
    t.recordGeminiRequest();
    t.recordGeminiRequest();
    t.recordGeminiRequest();
    expect(t.isGeminiExhausted()).toBe(true);

    const unlimited = new GeminiQuotaTracker({ geminiDailyLimit: 0, chatDailyLimit: 0 });
    unlimited.recordGeminiRequest();
    expect(unlimited.isGeminiExhausted()).toBe(false);
    expect(unlimited.tryConsumeChat()).toBe(true);
    expect(unlimited.getSnapshot().geminiRemaining).toBeNull();
    expect(unlimited.takeLowQuotaAlert()).toBeNull();
  });

  it('returns the low-quota alert exactly once per day when remaining <= 10%', () => {
    let now = Date.UTC(2026, 11, 22, 3, 0, 0);
    const repo = new StatsRepository(':memory:');
    const t = new GeminiQuotaTracker({ store: repo, geminiDailyLimit: 20, nowFn: () => now });
    for (let i = 0; i < 17; i++) t.recordGeminiRequest();
    expect(t.takeLowQuotaAlert()).toBeNull(); // 3 left (15%)
    t.recordGeminiRequest(); // 2 left (10%)
    expect(t.takeLowQuotaAlert()?.geminiRemaining).toBe(2);
    t.recordGeminiRequest();
    expect(t.takeLowQuotaAlert()).toBeNull();
    // Persisted flag: a new tracker on the same store does not alert again today
    const t2 = new GeminiQuotaTracker({ store: repo, geminiDailyLimit: 20, nowFn: () => now });
    expect(t2.takeLowQuotaAlert()).toBeNull();
    // Next LA day: counter and alert flag reset
    now += 24 * 60 * 60 * 1000;
    expect(t2.getGeminiUsed()).toBe(0);
    repo.close();
  });
});

describe('GeminiAiClient request counting', () => {
  it('reports every HTTP attempt (including fallback models) with its purpose', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('rate', { status: 429 }))
      .mockImplementation(async () => okResponse('ok'));
    const tracker = new GeminiQuotaTracker({ geminiDailyLimit: 100 });
    const purposes: string[] = [];
    const client = new GeminiAiClient({
      apiKey: 'k',
      model: 'm1',
      fallbackModels: ['m2'],
      fetchImpl: fetchMock,
      overloadRetryDelayMs: 0,
      onRequest: (info) => {
        purposes.push(`${info.purpose}@${info.model}`);
        tracker.recordGeminiRequest();
      },
    });

    await client.ask('halo', 'Andi');
    await client.generate({ systemInstruction: 's', prompt: 'p' });
    await client.comment('momen');
    await client.chooseUnoMove('pilih');
    await client.suggestUnoMove('saran');
    await client.recapGame('rekap');
    await client.parseLobbyCommand('ubah', 'ctx');

    expect(purposes[0]).toBe('ask@m1');
    expect(purposes[1]).toBe('ask@m2');
    expect(purposes.slice(2)).toEqual([
      'generate@m1',
      'comment@m1',
      'chooseUnoMove@m1',
      'suggestUnoMove@m1',
      'recapGame@m1',
      'parseLobbyCommand@m1',
    ]);
    expect(tracker.getGeminiUsed()).toBe(8);
  });

  it('never fails the AI request when the usage hook throws', async () => {
    const client = new GeminiAiClient({
      apiKey: 'k',
      model: 'm1',
      fallbackModels: [],
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(okResponse('aman')),
      onRequest: () => {
        throw new Error('db locked');
      },
    });
    await expect(client.ask('halo', 'Andi')).resolves.toBe('aman');
  });
});

describe('Quota-aware client (graceful degradation)', () => {
  it('skips AI commentary/recap once the Gemini limit is reached but keeps essential AI', async () => {
    const tracker = new GeminiQuotaTracker({ geminiDailyLimit: 1, chatDailyLimit: 0 });
    const base = {
      ask: vi.fn(async () => 'a'),
      generate: vi.fn(async () => 'g'),
      comment: vi.fn(async () => 'c'),
      recapGame: vi.fn(async () => 'r'),
    };
    const service = new AiAssistantService({
      aiClient: base,
      quotaTracker: tracker,
      nowFn: () => Date.now(),
      getPrefix: () => '.',
      enqueueText: async () => {},
      gameRegistry: new GameRegistry(),
      hasActiveUnoForPlayer: () => false,
    });
    const client = service.createQuotaAwareClient()!;
    await expect(client.comment!('x')).resolves.toBe('c');
    tracker.recordGeminiRequest();
    await expect(client.comment!('x')).resolves.toBe('');
    await expect(client.recapGame!('x')).resolves.toBe('');
    expect(base.comment).toHaveBeenCalledTimes(1);
    expect(base.recapGame).not.toHaveBeenCalled();
    await expect(client.generate!({ systemInstruction: 's', prompt: 'p' })).resolves.toBe('g');
  });
});

describe('.kuota command', () => {
  it('parses .kuota / .quota / .ai kuota and keeps "kuota" reserved in word games', () => {
    expect(parseCommand('.kuota')).toEqual({ type: 'quota' });
    expect(parseCommand('.quota')).toEqual({ type: 'quota' });
    expect(parseCommand('.ai kuota')).toEqual({ type: 'quota' });
    expect(parseCommand('.ai kuota habis kenapa?')).toMatchObject({ type: 'ai' });
    expect(parseSambungKataCommand('.kuota', '.', true)).toBeNull();
  });

  it('shows Gemini usage, remaining .ai chats, WIB reset time, and an estimate disclaimer', async () => {
    const now = Date.UTC(2026, 11, 22, 3, 0, 0);
    const tracker = new GeminiQuotaTracker({
      geminiDailyLimit: 1000,
      chatDailyLimit: 150,
      nowFn: () => now,
    });
    for (let i = 0; i < 12; i++) tracker.recordGeminiRequest();
    tracker.tryConsumeChat();
    const { controller, sent } = makeController({
      quotaTracker: tracker,
      aiClient: { ask: async () => 'x' },
      nowFn: () => now,
    });

    for (const text of ['.kuota', '.ai kuota']) {
      await controller.handleMessage({
        chatJid: 'g@g.us',
        senderJid: 'u1@s.whatsapp.net',
        senderName: 'Andi',
        text,
        isGroup: true,
      });
      const msg = sent.at(-1)!.text;
      expect(msg).toContain('KUOTA AI HARI INI');
      expect(msg).toContain('12/1000');
      expect(msg).toContain('149/150');
      expect(msg).toContain('15.00 WIB (Selasa, 22 Des)');
      expect(msg).toContain('bukan angka resmi Google');
    }
    controller.clearAllGames();
  });

  it('sends the low-quota alert once, to the chat that just got a reply', async () => {
    const tracker = new GeminiQuotaTracker({ geminiDailyLimit: 10, chatDailyLimit: 0 });
    for (let i = 0; i < 9; i++) tracker.recordGeminiRequest();
    const { controller, sent } = makeController({
      quotaTracker: tracker,
      aiClient: { ask: async () => 'x' },
    });
    const ctx = {
      chatJid: 'g@g.us',
      senderJid: 'u1@s.whatsapp.net',
      senderName: 'Andi',
      text: '.help',
      isGroup: true,
    };
    await controller.handleMessage(ctx);
    expect(sent.filter((s) => s.text.includes('Kuota AI hampir habis'))).toHaveLength(1);
    await controller.handleMessage(ctx);
    expect(sent.filter((s) => s.text.includes('Kuota AI hampir habis'))).toHaveLength(1);
    controller.clearAllGames();
  });
});

describe('Reply-to-bot & AI cooldown UX', () => {
  it('does not forward prefix-less replies to AI during an active game and reminds once per window', async () => {
    let now = 1_000_000;
    const ask = vi.fn(async () => 'AI jawab');
    const { controller, sent } = makeController({
      aiClient: { ask },
      aiRateLimiter: new IncomingRateLimiter(0),
      aiGroupCooldownMs: 0,
      nowFn: () => now,
    });
    const groupJid = 'sk@g.us';
    await controller.handleMessage({
      chatJid: groupJid,
      senderJid: 'u1@s.whatsapp.net',
      senderName: 'Andi',
      text: '.sambungkata',
      isGroup: true,
    });
    const reply = {
      chatJid: groupJid,
      senderJid: 'u1@s.whatsapp.net',
      senderName: 'Andi',
      text: 'kucing',
      isGroup: true,
      quotedText: 'Giliran Andi',
      isReplyingToBot: true,
    };
    const before = sent.length;
    await controller.handleMessage(reply);
    expect(ask).not.toHaveBeenCalled();
    expect(sent).toHaveLength(before + 1);
    expect(sent.at(-1)!.text).toContain('Sambung Kata');
    expect(sent.at(-1)!.text).toContain('.kata <jawaban>');

    // Second reply within the reminder window: silent, still not sent to AI
    now += 5_000;
    await controller.handleMessage(reply);
    expect(sent).toHaveLength(before + 1);
    expect(ask).not.toHaveBeenCalled();

    // After the window the reminder may be sent again
    now += 60_000;
    await controller.handleMessage(reply);
    expect(sent).toHaveLength(before + 2);

    // DM reply-to-bot without an active game in that DM still goes to AI
    await controller.handleMessage({
      ...reply,
      chatJid: 'u1@s.whatsapp.net',
      isGroup: false,
    });
    expect(ask).toHaveBeenCalledTimes(1);
    controller.clearAllGames();
  });

  it('sends "Tunggu sebentar" at most once per user cooldown window', async () => {
    let now = 50_000;
    const ask = vi.fn(async () => 'jawab');
    const { controller, sent } = makeController({
      aiClient: { ask },
      aiRateLimiter: new IncomingRateLimiter(8000),
      aiGroupCooldownMs: 0,
      nowFn: () => now,
    });
    const msg = {
      chatJid: 'u1@s.whatsapp.net',
      senderJid: 'u1@s.whatsapp.net',
      senderName: 'Andi',
      text: '.ai halo',
      isGroup: false,
    };
    await controller.handleMessage(msg);
    now += 1000;
    await controller.handleMessage(msg);
    now += 1000;
    await controller.handleMessage(msg);
    const notices = sent.filter((s) => s.text.includes('Tunggu sebentar'));
    expect(notices).toHaveLength(1);
    expect(notices[0].text).toContain('7 detik');
    expect(ask).toHaveBeenCalledTimes(1);

    now += 7000; // cooldown over
    await controller.handleMessage(msg);
    expect(ask).toHaveBeenCalledTimes(2);
    now += 1000;
    await controller.handleMessage(msg);
    expect(sent.filter((s) => s.text.includes('Tunggu sebentar'))).toHaveLength(2);
    controller.clearAllGames();
  });
});
