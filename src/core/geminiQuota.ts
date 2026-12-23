import { parseNonNegativeInt } from './utils.js';

/** Gemini daily quotas (RPD) reset at midnight Pacific Time. */
export const GEMINI_QUOTA_TIMEZONE = 'America/Los_Angeles';
export const DEFAULT_AI_DAILY_LIMIT = 150;
/** 0 = not configured (no total Gemini cap/alert, only counting). */
export const DEFAULT_GEMINI_DAILY_REQUEST_LIMIT = 0;
/** Send the low-quota alert once when remaining requests drop to this ratio or lower. */
export const GEMINI_LOW_QUOTA_RATIO = 0.1;

export const USAGE_KEY_GEMINI = 'gemini_requests';
export const USAGE_KEY_AI_CHAT = 'ai_chat';
export const USAGE_KEY_LOW_ALERT = 'gemini_low_alert';

/**
 * Persistence contract for daily AI usage counters (implemented by StatsRepository).
 */
export interface AiUsageStore {
  getAiUsage(dayKey: string, key: string): number;
  incrementAiUsage(dayKey: string, key: string, delta?: number): number;
  pruneAiUsage?(keepFromDayKey: string): void;
}

/** Simple in-memory store used when no SQLite repository is available (e.g. tests). */
export class InMemoryAiUsageStore implements AiUsageStore {
  private readonly counters = new Map<string, number>();

  getAiUsage(dayKey: string, key: string): number {
    return this.counters.get(`${dayKey}|${key}`) ?? 0;
  }

  incrementAiUsage(dayKey: string, key: string, delta = 1): number {
    const id = `${dayKey}|${key}`;
    const next = Math.max(0, (this.counters.get(id) ?? 0) + delta);
    this.counters.set(id, next);
    return next;
  }

  pruneAiUsage(keepFromDayKey: string): void {
    for (const id of this.counters.keys()) {
      if (id.split('|')[0] < keepFromDayKey) this.counters.delete(id);
    }
  }
}

export interface QuotaSnapshot {
  dayKey: string;
  geminiUsed: number;
  /** 0 when not configured. */
  geminiLimit: number;
  /** null when geminiLimit is not configured. */
  geminiRemaining: number | null;
  geminiExhausted: boolean;
  chatUsed: number;
  /** 0 when the `.ai` chat brake is disabled. */
  chatLimit: number;
  chatRemaining: number | null;
  resetAt: number;
}

export interface GeminiQuotaTrackerOptions {
  store?: AiUsageStore;
  geminiDailyLimit?: number;
  chatDailyLimit?: number;
  nowFn?: () => number;
  timeZone?: string;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getZonedParts(ts: number, timeZone: string): ZonedParts {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, fmt);
  }
  const map: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(ts))) {
    if (part.type !== 'literal') map[part.type] = Number(part.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

function getZoneOffsetMs(ts: number, timeZone: string): number {
  const p = getZonedParts(ts, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** Calendar day (YYYY-MM-DD) of `ts` in the given time zone. */
export function getQuotaDayKey(ts: number, timeZone = GEMINI_QUOTA_TIMEZONE): string {
  const p = getZonedParts(ts, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Epoch ms of the next local midnight in the given time zone (DST-aware). */
export function getNextQuotaResetAt(ts: number, timeZone = GEMINI_QUOTA_TIMEZONE): number {
  const p = getZonedParts(ts, timeZone);
  const guess = Date.UTC(p.year, p.month - 1, p.day + 1, 0, 0, 0);
  const offset = getZoneOffsetMs(guess, timeZone);
  let result = guess - offset;
  const corrected = getZoneOffsetMs(result, timeZone);
  if (corrected !== offset) result = guess - corrected;
  return result;
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const ID_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Formats epoch ms as WIB (UTC+7, no DST), e.g. "15.00 WIB (Selasa, 22 Des)". */
export function formatWibDateTime(ts: number): string {
  const d = new Date(ts + WIB_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}.${mm} WIB (${ID_DAY_NAMES[d.getUTCDay()]}, ${d.getUTCDate()} ${ID_MONTH_NAMES[d.getUTCMonth()]})`;
}

/**
 * Tracks estimated daily Gemini usage (all requests incl. fallback attempts) and the
 * separate `.ai` chat brake. Counters persist via {@link AiUsageStore} and reset at
 * midnight America/Los_Angeles, matching Gemini's daily quota reset.
 */
export class GeminiQuotaTracker {
  readonly geminiDailyLimit: number;
  readonly chatDailyLimit: number;
  private readonly store: AiUsageStore;
  private readonly nowFn: () => number;
  private readonly timeZone: string;
  private lastDayKey = '';

  constructor(options: GeminiQuotaTrackerOptions = {}) {
    this.store = options.store ?? new InMemoryAiUsageStore();
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.timeZone = options.timeZone ?? GEMINI_QUOTA_TIMEZONE;
    this.geminiDailyLimit =
      options.geminiDailyLimit ??
      parseNonNegativeInt(
        process.env.GEMINI_DAILY_REQUEST_LIMIT,
        DEFAULT_GEMINI_DAILY_REQUEST_LIMIT,
      );
    this.chatDailyLimit =
      options.chatDailyLimit ??
      parseNonNegativeInt(process.env.AI_DAILY_LIMIT, DEFAULT_AI_DAILY_LIMIT);
  }

  private currentDayKey(): string {
    const dayKey = getQuotaDayKey(this.nowFn(), this.timeZone);
    if (dayKey !== this.lastDayKey) {
      this.lastDayKey = dayKey;
      try {
        this.store.pruneAiUsage?.(dayKey);
      } catch {
        // Pruning old rows is best-effort.
      }
    }
    return dayKey;
  }

  private safeGet(dayKey: string, key: string): number {
    try {
      return this.store.getAiUsage(dayKey, key);
    } catch {
      return 0;
    }
  }

  private safeIncrement(dayKey: string, key: string, delta: number): number {
    try {
      return this.store.incrementAiUsage(dayKey, key, delta);
    } catch {
      return this.safeGet(dayKey, key);
    }
  }

  /** Records one HTTP request sent to Gemini (every model/fallback attempt counts). */
  recordGeminiRequest(): number {
    return this.safeIncrement(this.currentDayKey(), USAGE_KEY_GEMINI, 1);
  }

  getGeminiUsed(): number {
    return this.safeGet(this.currentDayKey(), USAGE_KEY_GEMINI);
  }

  /** True when the estimated total Gemini daily limit has been reached. */
  isGeminiExhausted(): boolean {
    return this.geminiDailyLimit > 0 && this.getGeminiUsed() >= this.geminiDailyLimit;
  }

  /** Consumes one `.ai` chat slot; returns false when the chat brake is reached. */
  tryConsumeChat(): boolean {
    if (this.chatDailyLimit <= 0) return true;
    const dayKey = this.currentDayKey();
    if (this.safeGet(dayKey, USAGE_KEY_AI_CHAT) >= this.chatDailyLimit) return false;
    this.safeIncrement(dayKey, USAGE_KEY_AI_CHAT, 1);
    return true;
  }

  /** Returns a `.ai` chat slot after a failed request. */
  refundChat(): void {
    if (this.chatDailyLimit <= 0) return;
    const dayKey = this.currentDayKey();
    if (this.safeGet(dayKey, USAGE_KEY_AI_CHAT) > 0) {
      this.safeIncrement(dayKey, USAGE_KEY_AI_CHAT, -1);
    }
  }

  getSnapshot(): QuotaSnapshot {
    const now = this.nowFn();
    const dayKey = this.currentDayKey();
    const geminiUsed = this.safeGet(dayKey, USAGE_KEY_GEMINI);
    const chatUsed = this.safeGet(dayKey, USAGE_KEY_AI_CHAT);
    const geminiLimit = this.geminiDailyLimit;
    const chatLimit = this.chatDailyLimit;
    return {
      dayKey,
      geminiUsed,
      geminiLimit,
      geminiRemaining: geminiLimit > 0 ? Math.max(0, geminiLimit - geminiUsed) : null,
      geminiExhausted: geminiLimit > 0 && geminiUsed >= geminiLimit,
      chatUsed,
      chatLimit,
      chatRemaining: chatLimit > 0 ? Math.max(0, chatLimit - chatUsed) : null,
      resetAt: getNextQuotaResetAt(now, this.timeZone),
    };
  }

  /**
   * Returns a snapshot exactly once per quota day when remaining Gemini requests
   * drop to ≤10% of the configured limit; otherwise null. The flag is persisted.
   */
  takeLowQuotaAlert(): QuotaSnapshot | null {
    if (this.geminiDailyLimit <= 0) return null;
    const snapshot = this.getSnapshot();
    const remaining = snapshot.geminiRemaining ?? 0;
    if (remaining > this.geminiDailyLimit * GEMINI_LOW_QUOTA_RATIO) return null;
    if (this.safeGet(snapshot.dayKey, USAGE_KEY_LOW_ALERT) > 0) return null;
    this.safeIncrement(snapshot.dayKey, USAGE_KEY_LOW_ALERT, 1);
    return snapshot;
  }
}
