// Keeps Exlide's Groq use well inside the free limits, so a lesson never
// burns a whole minute or day of quota in one go. Limits are read from
// Groq's own reply headers (requests per day, tokens per minute) and are
// never trusted to stay the same; until the first reply the strict values
// below are assumed. Groq does not send its tokens-per-day limit, so that one
// is the documented free value. Pure: the clock and storage are outside.

import type { RateLimits } from './openai-chat.ts';

/** Share of the per-minute token limit Exlide may use: never a whole minute in one go. */
export const MINUTE_SHARE = 0.5;
/** Share of the daily limits Exlide may use: some room is always left. */
export const DAY_SHARE = 0.9;
/** Assumed until Groq's first reply says otherwise (a reported cut to 100/day is the strictest case). */
export const ASSUMED_LIMITS = { requestsPerDay: 100, tokensPerMinute: 8000, tokensPerDay: 200_000 } as const;
/** Wait after a "too many requests" reply that gives no retry-after. */
const DEFAULT_PAUSE_MS = 60_000;

/** Why a Groq call is not allowed right now; null = allowed. */
export type BudgetBlock = 'paused' | 'key' | 'day-requests' | 'day-tokens' | 'minute';

export class GroqBudgetError extends Error {
  readonly reason: BudgetBlock;
  constructor(reason: BudgetBlock) {
    super(`Groq not used now: ${reason}`);
    this.name = 'GroqBudgetError';
    this.reason = reason;
  }
}

/** Today's use. */
export interface DailyUsage {
  /** UTC date, YYYY-MM-DD. */
  day: string;
  requests: number;
  tokens: number;
}

/** What is stored between lessons (per browser): today's use and the limits Groq last reported. */
export interface SavedUsage extends DailyUsage {
  requestsPerDay?: number;
  tokensPerMinute?: number;
}

export interface BudgetView extends DailyUsage {
  /** Requests Exlide allows itself today (the lower of the setting and 90% of Groq's limit). */
  requestCap: number;
  requestsPerDay: number;
  tokensPerMinute: number;
  /** From Groq's last reply; null before the first one. */
  requestsLeftToday: number | null;
  block: BudgetBlock | null;
}

export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Rough token count for a prompt: about 3.5 characters per token, on the safe side. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 3.5);

export interface GroqBudgetOptions {
  /** The teacher's own daily cap on Groq requests (Settings). */
  dailyRequestCap: number;
  now: () => number;
  saved?: SavedUsage | null;
}

export class GroqBudget {
  private readonly cap: number;
  private readonly now: () => number;
  private usage: DailyUsage;
  private minute: Array<{ at: number; tokens: number }> = [];
  private requestsPerDay: number = ASSUMED_LIMITS.requestsPerDay;
  private tokensPerMinute: number = ASSUMED_LIMITS.tokensPerMinute;
  private requestsLeftToday: number | null = null;
  private pausedUntil = 0;
  private keyRejected = false;

  constructor(options: GroqBudgetOptions) {
    this.cap = Math.max(0, Math.floor(options.dailyRequestCap));
    this.now = options.now;
    const today = dayOf(this.now());
    const saved = options.saved;
    this.usage = saved?.day === today ? { day: today, requests: saved.requests, tokens: saved.tokens } : { day: today, requests: 0, tokens: 0 };
    if (saved?.requestsPerDay !== undefined && saved.requestsPerDay > 0) this.requestsPerDay = saved.requestsPerDay;
    if (saved?.tokensPerMinute !== undefined && saved.tokensPerMinute > 0) this.tokensPerMinute = saved.tokensPerMinute;
  }

  /** Why a call of about `tokens` tokens may not go out now, or null if it may. */
  check(tokens: number): BudgetBlock | null {
    const now = this.now();
    this.rollDay(now);
    if (this.keyRejected) return 'key';
    if (now < this.pausedUntil) return 'paused';
    if (this.usage.requests >= this.requestCap()) return 'day-requests';
    if (this.requestsLeftToday !== null && this.requestsLeftToday <= this.requestsPerDay - Math.floor(this.requestsPerDay * DAY_SHARE)) {
      return 'day-requests'; // the same key is also used elsewhere: Groq's own count is lower
    }
    if (this.usage.tokens + tokens > ASSUMED_LIMITS.tokensPerDay * DAY_SHARE) return 'day-tokens';
    this.minute = this.minute.filter((entry) => entry.at > now - 60_000);
    const thisMinute = this.minute.reduce((sum, entry) => sum + entry.tokens, 0);
    if (thisMinute + tokens > this.tokensPerMinute * MINUTE_SHARE) return 'minute';
    return null;
  }

  /** After a successful reply: count it, and learn the current limits from the headers. */
  record(tokens: number, limits: RateLimits): void {
    const now = this.now();
    this.rollDay(now);
    this.usage = { ...this.usage, requests: this.usage.requests + 1, tokens: this.usage.tokens + tokens };
    this.minute.push({ at: now, tokens });
    this.learn(limits);
  }

  /** "Too many requests": wait as long as Groq says (or a minute). The request counts. */
  rateLimited(limits: RateLimits): void {
    const now = this.now();
    this.rollDay(now);
    this.usage = { ...this.usage, requests: this.usage.requests + 1 };
    this.pausedUntil = now + (limits.retryAfterMs ?? DEFAULT_PAUSE_MS);
    this.learn(limits);
  }

  /** Groq rejected the key: no more calls until a new key is saved (a new budget). */
  rejectKey(): void {
    this.keyRejected = true;
  }

  get saved(): SavedUsage {
    return { ...this.usage, requestsPerDay: this.requestsPerDay, tokensPerMinute: this.tokensPerMinute };
  }

  view(): BudgetView {
    const block = this.check(0);
    return {
      ...this.usage,
      requestCap: this.requestCap(),
      requestsPerDay: this.requestsPerDay,
      tokensPerMinute: this.tokensPerMinute,
      requestsLeftToday: this.requestsLeftToday,
      block,
    };
  }

  private requestCap(): number {
    return Math.min(this.cap, Math.floor(this.requestsPerDay * DAY_SHARE));
  }

  private learn(limits: RateLimits): void {
    if (limits.requestsPerDay !== null && limits.requestsPerDay > 0) this.requestsPerDay = limits.requestsPerDay;
    if (limits.tokensPerMinute !== null && limits.tokensPerMinute > 0) this.tokensPerMinute = limits.tokensPerMinute;
    if (limits.requestsLeftToday !== null) this.requestsLeftToday = limits.requestsLeftToday;
  }

  private rollDay(now: number): void {
    const today = dayOf(now);
    if (today === this.usage.day) return;
    this.usage = { day: today, requests: 0, tokens: 0 };
    this.requestsLeftToday = null;
  }
}
