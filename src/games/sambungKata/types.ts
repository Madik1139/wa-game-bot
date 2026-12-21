import type { LockableSession } from '../../core/sessionStore.js';

export type SambungKataPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';
export type SambungKataChainMode = '1huruf' | '2huruf';
export type SambungKataValidationMode = 'ketat' | 'santai';

export interface SambungKataRules {
  lives: number;
  turnTimeoutSec: number;
  chainMode: SambungKataChainMode;
  minWordLength: number;
  validation: SambungKataValidationMode;
}

export interface SambungKataPlayer {
  jid: string;
  name: string;
  isBot: boolean;
  lives: number;
  maxLives: number;
  alive: boolean;
  score: number;
  wordsCount: number;
}

export interface SambungKataHistoryEntry {
  word: string;
  playerJid?: string;
  playerName: string;
  points: number;
}

export interface SambungKataSession extends LockableSession {
  chatJid: string;
  groupName?: string;
  hostJid: string;
  phase: SambungKataPhase;
  players: SambungKataPlayer[];
  turnIndex: number;
  currentWord: string;
  requiredPrefix: string;
  usedWords: string[];
  history: SambungKataHistoryEntry[];
  consecutiveFailures: number;
  turnNumber: number;
  rules: SambungKataRules;
  winnerJid?: string;
  createdAt: number;
  updatedAt: number;
}

export type SambungKataCommand =
  | { type: 'create' }
  | { type: 'join' }
  | { type: 'leave' }
  | { type: 'addbot'; count: number }
  | { type: 'delbot' }
  | { type: 'start' }
  | { type: 'stop' }
  | { type: 'status' }
  | { type: 'rule'; args: string[] }
  | { type: 'submit_word'; word: string; isDirect: boolean };
