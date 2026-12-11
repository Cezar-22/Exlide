import { describe, expect, it } from 'vitest';
import { ASSUMED_LIMITS, dayOf, estimateTokens, GroqBudget } from '../src/core/groq-budget.ts';
import type { RateLimits } from '../src/core/openai-chat.ts';

const NOON = Date.UTC(2026, 11, 10, 12, 0, 0);

const limits = (over: Partial<RateLimits> = {}): RateLimits => ({
  requestsPerDay: 1000,
  requestsLeftToday: 990,
  tokensPerMinute: 8000,
  tokensLeftThisMinute: 7000,
  retryAfterMs: null,
  ...over,
});

function setup(cap = 300) {
  const clock = { now: NOON };
  const budget = new GroqBudget({ dailyRequestCap: cap, now: () => clock.now });
  return { clock, budget };
}

describe('GroqBudget', () => {
  it('assumes the strict limits until Groq answers, then learns them from the headers', () => {
    const { budget } = setup(300);
    expect(budget.view().requestCap).toBe(Math.floor(ASSUMED_LIMITS.requestsPerDay * 0.9)); // 90 of an assumed 100
    budget.record(1000, limits());
    expect(budget.view()).toMatchObject({ requestCap: 300, requestsPerDay: 1000, requests: 1, tokens: 1000, requestsLeftToday: 990 });
  });

  it('never uses more than half of a minute of tokens', () => {
    const { clock, budget } = setup();
    budget.record(3000, limits());
    expect(budget.check(900)).toBeNull(); // 3900 of 4000
    expect(budget.check(1100)).toBe('minute');
    clock.now += 61_000;
    expect(budget.check(3900)).toBeNull();
  });

  it('stops at the daily cap: the teacher setting or 90% of Groq limit, whichever is lower', () => {
    const { budget } = setup(3);
    budget.record(10, limits());
    budget.record(10, limits());
    expect(budget.check(10)).toBeNull();
    budget.record(10, limits());
    expect(budget.check(10)).toBe('day-requests');

    const strict = setup(300).budget;
    strict.record(10, limits({ requestsPerDay: 100, requestsLeftToday: 50 }));
    expect(strict.view().requestCap).toBe(90);
  });

  it("respects Groq's own count when the key is also used elsewhere", () => {
    const { budget } = setup();
    budget.record(10, limits({ requestsLeftToday: 100 })); // 10% of 1000 left
    expect(budget.check(10)).toBe('day-requests');
  });

  it('stops before 90% of the daily tokens', () => {
    const { clock, budget } = setup(10_000);
    for (let i = 0; i < 45; i++) {
      budget.record(4000, limits({ tokensPerMinute: 1_000_000 }));
      clock.now += 1000;
    }
    expect(budget.view().tokens).toBe(180_000);
    expect(budget.check(100)).toBe('day-tokens');
  });

  it('pauses for retry-after on "too many requests", a minute without it', () => {
    const { clock, budget } = setup();
    budget.rateLimited(limits({ retryAfterMs: 5000 }));
    expect(budget.check(10)).toBe('paused');
    clock.now += 5001;
    expect(budget.check(10)).toBeNull();
    budget.rateLimited(limits());
    clock.now += 59_000;
    expect(budget.check(10)).toBe('paused');
  });

  it('a rejected key blocks everything', () => {
    const { budget } = setup();
    budget.rejectKey();
    expect(budget.check(0)).toBe('key');
  });

  it('starts a new day at UTC midnight and keeps today across lessons', () => {
    const { clock, budget } = setup();
    budget.record(500, limits());
    const again = new GroqBudget({ dailyRequestCap: 300, now: () => clock.now, saved: budget.saved });
    expect(again.view()).toMatchObject({ requests: 1, tokens: 500 });
    clock.now = Date.UTC(2026, 11, 11, 0, 0, 1);
    expect(again.view()).toMatchObject({ day: '2026-12-11', requests: 0, tokens: 0 });
    const stale = new GroqBudget({ dailyRequestCap: 300, now: () => clock.now, saved: { day: '2026-12-01', requests: 80, tokens: 1 } });
    expect(stale.view().requests).toBe(0);
  });

  it('remembers the limits Groq reported, also on the next day', () => {
    const { clock, budget } = setup(300);
    budget.record(10, limits({ requestsPerDay: 1000, tokensPerMinute: 6000 }));
    clock.now = Date.UTC(2026, 11, 11, 9);
    const next = new GroqBudget({ dailyRequestCap: 300, now: () => clock.now, saved: budget.saved });
    expect(next.view()).toMatchObject({ requests: 0, requestCap: 300, requestsPerDay: 1000, tokensPerMinute: 6000 });
  });

  it('estimates tokens on the safe side', () => {
    expect(estimateTokens('x'.repeat(350))).toBe(100);
    expect(dayOf(NOON)).toBe('2026-12-10');
  });
});
