import { describe, expect, it } from 'vitest';
import {
  isAbcStartCommand,
  parseAbcCommand,
} from '../../../src/games/abcLimaDasar/commands.js';
import {
  ABC_DUPLICATE_POINTS,
  ABC_UNIQUE_POINTS,
  addAbcBots,
  applyAbcRoundResults,
  beginNextAbcRound,
  calculateLetterFromFingers,
  checkLocalCategoryAnswer,
  createAbcLobby,
  getEffectiveAbcRules,
  joinAbcLobby,
  pickLocalBotAbcAnswer,
  pickRandomAbcLetter,
  resolveAbcFingerPhase,
  scoreAbcRoundSubmissions,
  startAbcGame,
  submitAbcAnswer,
  submitAbcFinger,
} from '../../../src/games/abcLimaDasar/engine.js';

describe('ABC 5 Dasar Engine & Command Parser', () => {
  it('parses start, finger counts, direct answers, and preserves global commands', () => {
    expect(isAbcStartCommand('.abc', '.')).toBe(true);
    expect(isAbcStartCommand('.abc5dasar 7', '.')).toBe(true);
    expect(isAbcStartCommand('.5dasar', '.')).toBe(true);
    expect(isAbcStartCommand('.uno', '.')).toBe(false);

    expect(parseAbcCommand('.abc 7', '.')).toEqual({
      type: 'create',
      rounds: 7,
    });
    expect(parseAbcCommand('.5', '.', 'FINGER_PHASE')).toEqual({
      type: 'finger',
      count: 5,
      isDirect: true,
    });
    expect(parseAbcCommand('.jari 8', '.', 'FINGER_PHASE')).toEqual({
      type: 'finger',
      count: 8,
      isDirect: false,
    });
    expect(parseAbcCommand('.mangga', '.', 'ANSWER_PHASE')).toEqual({
      type: 'answer',
      text: 'mangga',
      isDirect: true,
    });
    expect(parseAbcCommand('.nasi goreng', '.', 'ANSWER_PHASE')).toEqual({
      type: 'answer',
      text: 'nasi goreng',
      isDirect: true,
    });
    expect(parseAbcCommand('.jawab apel', '.', 'ANSWER_PHASE')).toEqual({
      type: 'answer',
      text: 'apel',
      isDirect: false,
    });

    // Global commands must not be swallowed
    expect(parseAbcCommand('.help', '.', 'ANSWER_PHASE')).toBeNull();
    expect(parseAbcCommand('.ai apa itu', '.', 'ANSWER_PHASE')).toBeNull();
    expect(parseAbcCommand('.lb', '.', 'ANSWER_PHASE')).toBeNull();
  });

  it('calculates initial letter accurately from finger sums (A=1 .. Z=26, wraparound 27=A)', () => {
    expect(calculateLetterFromFingers({ p1: 1 })).toEqual({
      totalFingers: 1,
      letter: 'A',
      usedRandomFallback: false,
    });
    expect(calculateLetterFromFingers({ p1: 5, p2: 8 })).toEqual({
      totalFingers: 13,
      letter: 'M',
      usedRandomFallback: false,
    });
    expect(calculateLetterFromFingers({ p1: 10, p2: 10, p3: 6 })).toEqual({
      totalFingers: 26,
      letter: 'Z',
      usedRandomFallback: false,
    });
    expect(calculateLetterFromFingers({ p1: 10, p2: 10, p3: 7 })).toEqual({
      totalFingers: 27,
      letter: 'A',
      usedRandomFallback: false,
    });

    const fallback = calculateLetterFromFingers({}, () => 0);
    expect(fallback.usedRandomFallback).toBe(true);
    expect(fallback.letter).toBe('A');
  });

  it('runs FINGER_PHASE -> ANSWER_PHASE -> scoring (unique vs duplicate vs invalid)', () => {
    let lobby = createAbcLobby('g@g.us', 'p1', 'Dika', 3, 1000);
    lobby = joinAbcLobby(lobby, 'p2', 'Budi', false, 1001);
    lobby = joinAbcLobby(lobby, 'p3', 'Cici', false, 1002);

    const started = startAbcGame(lobby, () => 0.0, 1003);
    expect(started.phase).toBe('FINGER_PHASE');
    expect(started.currentRound).toBe(1);
    expect(started.currentCategory).toBeTruthy();

    // 3 players submit 4 + 4 + 5 = 13 -> M
    const f1 = submitAbcFinger(started, 'p1', 4, 1004);
    expect(f1.allHumansSubmitted).toBe(false);
    const f2 = submitAbcFinger(f1.session, 'p2', 4, 1005);
    expect(f2.allHumansSubmitted).toBe(false);
    const f3 = submitAbcFinger(f2.session, 'p3', 5, 1006);
    expect(f3.allHumansSubmitted).toBe(true);

    const resolved = resolveAbcFingerPhase(f3.session, () => 0.5, 1007);
    expect(resolved.totalFingers).toBe(13);
    expect(resolved.letter).toBe('M');
    expect(resolved.session.phase).toBe('ANSWER_PHASE');

    // Wrong initial letter throws
    expect(() =>
      submitAbcAnswer(resolved.session, 'p1', 'Apel', 1008),
    ).toThrow('WRONG_INITIAL_LETTER');

    // Valid format & initial letter M: p1 & p2 duplicate ("Mangga"), p3 unique ("Melon")
    const a1 = submitAbcAnswer(resolved.session, 'p1', 'Mangga', 1009);
    const a2 = submitAbcAnswer(a1.session, 'p2', 'mangga', 1010);
    const a3 = submitAbcAnswer(a2.session, 'p3', 'Melon', 1011);
    expect(a3.allHumansAnswered).toBe(true);

    const evaluated = scoreAbcRoundSubmissions(
      Object.values(a3.session.submissions),
      {
        p1: { valid: true },
        p2: { valid: true },
        p3: { valid: true },
      },
    );

    const byId = Object.fromEntries(evaluated.map((e) => [e.playerJid, e]));
    expect(byId.p1.unique).toBe(false);
    expect(byId.p1.points).toBe(ABC_DUPLICATE_POINTS);
    expect(byId.p2.unique).toBe(false);
    expect(byId.p2.points).toBe(ABC_DUPLICATE_POINTS);
    expect(byId.p3.unique).toBe(true);
    expect(byId.p3.points).toBe(ABC_UNIQUE_POINTS);

    const applied = applyAbcRoundResults(a3.session, evaluated, 1012);
    expect(applied.finished).toBe(false);
    expect(applied.session.phase).toBe('BETWEEN_ROUNDS');

    const round2 = beginNextAbcRound(applied.session, () => 0.5, 1013);
    expect(round2.currentRound).toBe(2);
    expect(round2.phase).toBe('FINGER_PHASE');
  });

  it('supports acak letterMode, local category dictionary, and Bot AI answers', () => {
    const rules = getEffectiveAbcRules({ letterMode: 'acak', rounds: 3 });
    let lobby = createAbcLobby('g@g.us', 'p1', 'Dika', undefined, 1000, rules);
    const withBot = addAbcBots(lobby, 1, 1001);
    const started = startAbcGame(withBot.session, () => 0.2, 1002);

    expect(started.phase).toBe('ANSWER_PHASE');
    expect(started.currentLetter).toMatch(/^[A-Z]$/);

    expect(checkLocalCategoryAnswer('buah', 'Mangga')).toBe(true);
    expect(checkLocalCategoryAnswer('buah', 'Meja')).toBe(false);
    expect(checkLocalCategoryAnswer('makanan', 'Nasi Goreng')).toBe(true);

    const randomLetter = pickRandomAbcLetter('hewan', ['A', 'B'], () => 0.3);
    expect(randomLetter).toMatch(/^[A-Z]$/);
    expect(['A', 'B']).not.toContain(randomLetter);

    const botAns = pickLocalBotAbcAnswer('buah', 'M', () => 0.1);
    expect(botAns).toBeTruthy();
    expect(botAns!.startsWith('m')).toBe(true);
  });
});
