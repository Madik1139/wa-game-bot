import type { LockableSession } from '../../core/sessionStore.js';

export type AbcPhase =
  | 'LOBBY'
  | 'FINGER_PHASE'
  | 'ANSWER_PHASE'
  | 'BETWEEN_ROUNDS'
  | 'FINISHED';

export type AbcLetterMode = 'jari' | 'acak';
export type AbcScoringMode = 'unik' | 'rebutan';

export interface AbcRules {
  letterMode: AbcLetterMode;
  rounds: number;
  fingerTimeoutSec: number;
  answerTimeoutSec: number;
  scoringMode: AbcScoringMode;
}

export interface AbcCategory {
  id: string;
  label: string;
  emoji: string;
}

export interface AbcPlayer {
  jid: string;
  name: string;
  isBot: boolean;
  score: number;
  validAnswers: number;
  uniqueAnswers: number;
}

export interface AbcRoundSubmission {
  playerJid: string;
  playerName: string;
  isBot: boolean;
  rawAnswer: string;
  normalizedAnswer: string;
  submittedAt: number;
}

export interface AbcEvaluatedAnswer {
  playerJid: string;
  playerName: string;
  isBot: boolean;
  answer: string;
  valid: boolean;
  unique: boolean;
  points: number;
  reason?: string;
}

export interface AbcSession extends LockableSession {
  chatJid: string;
  groupName?: string;
  hostJid: string;
  phase: AbcPhase;
  players: AbcPlayer[];
  currentRound: number;
  totalRounds: number;
  categories: AbcCategory[];
  currentCategory: AbcCategory | null;
  currentLetter: string;
  usedLetters: string[];
  fingers: Record<string, number>;
  submissions: Record<string, AbcRoundSubmission>;
  rules: AbcRules;
  createdAt: number;
  updatedAt: number;
}

export type AbcCommand =
  | { type: 'create'; rounds?: number }
  | { type: 'join' }
  | { type: 'leave' }
  | { type: 'addbot'; count: number }
  | { type: 'delbot' }
  | { type: 'start' }
  | { type: 'stop' }
  | { type: 'skip' }
  | { type: 'status' }
  | { type: 'rule'; args: string[] }
  | { type: 'finger'; count: number; isDirect: boolean }
  | { type: 'answer'; text: string; isDirect: boolean };
