import { describe, expect, it } from 'vitest';
import {
  isSambungKataStartCommand,
  parseSambungKataCommand,
} from '../../../src/games/sambungKata/commands.js';
import {
  addSambungKataBots,
  applySambungTurnFailure,
  applyValidSambungWord,
  createSambungKataLobby,
  getCurrentPlayer,
  getEffectiveSambungKataRules,
  getRequiredPrefix,
  isInLocalDictionary,
  isPlausibleIndonesianWord,
  joinSambungKataLobby,
  leaveSambungKataLobby,
  pickLocalBotWord,
  precheckSambungWord,
  removeSambungKataBot,
  SK_BASE_POINTS,
  SK_LONG_WORD_BONUS,
  SK_WINNER_BONUS,
  startSambungKataGame,
  surrenderSambungKataPlayer,
} from '../../../src/games/sambungKata/engine.js';

describe('Sambung Kata Engine & Command Parser', () => {
  it('parses start, lobby, explicit .kata, and direct word commands safely', () => {
    expect(isSambungKataStartCommand('.sambungkata', '.')).toBe(true);
    expect(isSambungKataStartCommand('.sk', '.')).toBe(true);
    expect(isSambungKataStartCommand('.wordchain', '.')).toBe(true);
    expect(isSambungKataStartCommand('.uno', '.')).toBe(false);

    expect(parseSambungKataCommand('.kata laut', '.', false)).toEqual({
      type: 'submit_word',
      word: 'laut',
      isDirect: false,
    });
    // Reserved commands must NOT be parsed as direct words
    expect(parseSambungKataCommand('.help', '.', true)).toBeNull();
    expect(parseSambungKataCommand('.ai halo', '.', true)).toBeNull();
    expect(parseSambungKataCommand('.rank', '.', true)).toBeNull();
    expect(parseSambungKataCommand('.lb', '.', true)).toBeNull();
    expect(parseSambungKataCommand('.top', '.', true)).toBeNull();

    // Explicit `.kata top` still works for words that match reserved commands
    expect(parseSambungKataCommand('.kata top', '.', true)).toEqual({
      type: 'submit_word',
      word: 'top',
      isDirect: false,
    });

    // Direct word shortcut works during PLAYING
    expect(parseSambungKataCommand('.laut', '.', true)).toEqual({
      type: 'submit_word',
      word: 'laut',
      isDirect: true,
    });
    expect(parseSambungKataCommand('.laut', '.', false)).toBeNull();
  });

  it('enforces rule bounds including 2huruf minimum word length', () => {
    const r = getEffectiveSambungKataRules({
      lives: 3,
      turnTimeoutSec: 30,
      chainMode: '2huruf',
      minWordLength: 2,
      validation: 'santai',
    });
    expect(r.lives).toBe(3);
    expect(r.chainMode).toBe('2huruf');
    expect(r.minWordLength).toBe(3); // bumped from 2 -> 3 for 2huruf
    expect(r.validation).toBe('santai');
  });

  it('handles lobby join, addbot, delbot, leave, and game start', () => {
    let lobby = createSambungKataLobby('g@g.us', 'p1', 'Dika', 1000);
    lobby = joinSambungKataLobby(lobby, 'p2', 'Budi', false, 1001);
    const added = addSambungKataBots(lobby, 1, 1002);
    expect(added.addedNames).toHaveLength(1);
    expect(added.session.players).toHaveLength(3);

    const removed = removeSambungKataBot(added.session, 1003);
    expect(removed.removedName).toBe(added.addedNames[0]);
    expect(removed.session.players).toHaveLength(2);

    const started = startSambungKataGame(removed.session, () => 0.1, 1004);
    expect(started.phase).toBe('PLAYING');
    expect(started.currentWord.length).toBeGreaterThanOrEqual(3);
    expect(started.requiredPrefix).toBe(
      getRequiredPrefix(started.currentWord, '1huruf'),
    );
    expect(started.usedWords).toContain(started.currentWord);

    // Leaving lobby until no human remains dissolves it
    const l2 = leaveSambungKataLobby(lobby, 'p1', 1005);
    expect(l2.dissolved).toBe(false);
    expect(l2.session.hostJid).toBe('p2');
    const l3 = leaveSambungKataLobby(l2.session, 'p2', 1006);
    expect(l3.dissolved).toBe(true);
  });

  it('validates word prefix, length, duplicate, dictionary, and phonotactics', () => {
    let lobby = createSambungKataLobby('g@g.us', 'p1', 'Dika', 1000);
    lobby = joinSambungKataLobby(lobby, 'p2', 'Budi', false, 1001);
    const started = {
      ...startSambungKataGame(lobby, () => 0.0, 1002),
      currentWord: 'apel',
      requiredPrefix: 'l',
      usedWords: ['apel'],
      turnIndex: 0,
    };
    const current = getCurrentPlayer(started)!;
    const other = started.players.find((p) => p.jid !== current.jid)!;

    expect(precheckSambungWord(started, other.jid, 'laut')).toEqual({
      ok: false,
      reason: 'NOT_YOUR_TURN',
    });
    expect(precheckSambungWord(started, current.jid, 'la')).toEqual({
      ok: false,
      reason: 'TOO_SHORT',
    });
    expect(precheckSambungWord(started, current.jid, 'mangga')).toEqual({
      ok: false,
      reason: 'WRONG_PREFIX',
    });
    expect(precheckSambungWord(started, current.jid, 'laut123')).toEqual({
      ok: false,
      reason: 'INVALID_FORMAT',
    });

    // Known local dictionary word skips AI validation
    expect(isInLocalDictionary('laut')).toBe(true);
    expect(precheckSambungWord(started, current.jid, 'laut')).toEqual({
      ok: true,
      normalizedWord: 'laut',
      needsAiValidation: false,
    });

    // Unknown plausible word triggers AI validation in ketat mode
    expect(precheckSambungWord(started, current.jid, 'laksamana')).toEqual({
      ok: true,
      normalizedWord: 'laksamana',
      needsAiValidation: true,
    });

    // Gibberish rejected by phonotactic heuristic
    expect(isPlausibleIndonesianWord('zzzzz')).toBe(false);
    expect(isPlausibleIndonesianWord('lbcdfg')).toBe(false);
    expect(isPlausibleIndonesianWord('lautan')).toBe(true);

    // Apply valid long word (>= 6 chars earns bonus)
    const applied = applyValidSambungWord(started, current.jid, 'lampu', 1005);
    expect(applied.pointsAwarded).toBe(SK_BASE_POINTS);
    expect(applied.session.requiredPrefix).toBe('u');
    expect(applied.session.usedWords).toContain('lampu');

    // Duplicate word rejected next
    const dupCheck = precheckSambungWord(
      { ...applied.session, requiredPrefix: 'l' },
      other.jid,
      'lampu',
    );
    expect(dupCheck).toEqual({ ok: false, reason: 'ALREADY_USED' });

    const longWord = applyValidSambungWord(
      applied.session,
      other.jid,
      'udangku',
      1006,
    );
    expect(longWord.pointsAwarded).toBe(SK_BASE_POINTS + SK_LONG_WORD_BONUS);
  });

  it('handles lives decrement, dead-end reset after 2 failures, elimination, and winner bonus', () => {
    let lobby = createSambungKataLobby('g@g.us', 'p1', 'Dika', 1000, {
      lives: 2,
    });
    lobby = joinSambungKataLobby(lobby, 'p2', 'Budi', false, 1001);
    lobby = joinSambungKataLobby(lobby, 'p3', 'Cici', false, 1002);
    const started = {
      ...startSambungKataGame(lobby, () => 0.1, 1003),
      currentWord: 'zebra',
      requiredPrefix: 'a',
      usedWords: ['zebra'],
      turnIndex: 0,
    };

    // 1st failure: p0 loses 1 life (still alive)
    const f1 = applySambungTurnFailure(started, () => 0.2, 1004);
    expect(f1.eliminated).toBe(false);
    expect(f1.finished).toBe(false);
    expect(f1.failedPlayer.lives).toBe(1);
    expect(f1.resetWord).toBeUndefined();

    // 2nd consecutive failure: p1 loses 1 life AND starter word rotates to avoid dead-end
    const f2 = applySambungTurnFailure(f1.session, () => 0.2, 1005);
    expect(f2.eliminated).toBe(false);
    expect(f2.resetWord).toBeTruthy();
    expect(f2.session.consecutiveFailures).toBe(0);

    // Surrender eliminates immediately; when 1 player remains game finishes with winner bonus
    const s1 = surrenderSambungKataPlayer(
      f2.session,
      f2.session.players[0].jid,
      1006,
    );
    expect(s1.finished).toBe(false);
    const s2 = surrenderSambungKataPlayer(
      s1.session,
      s1.session.players[1].jid,
      1007,
    );
    expect(s2.finished).toBe(true);
    expect(s2.winner?.jid).toBe(s1.session.players[2].jid);
    expect(s2.winner?.score).toBe(SK_WINNER_BONUS);
  });

  it('picks valid unused local words for Bot AI', () => {
    let lobby = createSambungKataLobby('g@g.us', 'p1', 'Dika', 1000);
    const added = addSambungKataBots(lobby, 1, 1001);
    const started = {
      ...startSambungKataGame(added.session, () => 0.1, 1002),
      currentWord: 'apel',
      requiredPrefix: 'l',
      usedWords: ['apel'],
    };
    const botWord = pickLocalBotWord(started, () => 0.5);
    expect(botWord).toBeTruthy();
    expect(botWord!.startsWith('l')).toBe(true);
    expect(botWord!.length).toBeGreaterThanOrEqual(3);
  });
});
