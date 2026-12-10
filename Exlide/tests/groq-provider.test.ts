import { describe, expect, it } from 'vitest';
import { forgetGroqKey, groqKeyStatus, GroqProvider, saveGroqKey } from '../src/adapters/llm/groq.ts';
import { GroqBudget, GroqBudgetError } from '../src/core/groq-budget.ts';

const request = { system: 'S', user: 'U', jsonSchema: { type: 'object' }, temperature: 0.2, maxTokens: 500, timeoutMs: 5000 };
const NOON = Date.UTC(2026, 11, 10, 12);

function fakeFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const impl: typeof fetch = (input, init) => {
    calls.push({ url: String(input), init });
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
  };
  return { calls, impl };
}

function setup(status: number, body: unknown, headers: Record<string, string> = {}) {
  const clock = { now: NOON };
  const budget = new GroqBudget({ dailyRequestCap: 300, now: () => clock.now });
  const net = fakeFetch(status, body, headers);
  const usage: number[] = [];
  const provider = new GroqProvider({ model: 'openai/gpt-oss-120b', budget, fetch: net.impl, onUsage: (b) => usage.push(b.view().requests) });
  return { clock, budget, net, usage, provider };
}

describe('GroqProvider', () => {
  it('calls the local proxy (never Groq directly, never with a key) and counts the reply', async () => {
    const { provider, net, budget, usage } = setup(200, { choices: [{ message: { content: '{"a":1}' } }], usage: { total_tokens: 640 } }, { 'x-ratelimit-limit-requests': '1000' });
    expect(await provider.complete(request)).toBe('{"a":1}');
    expect(net.calls[0]?.url).toBe('/api/groq/chat/completions');
    const headers = JSON.stringify(net.calls[0]?.init?.headers);
    expect(headers).not.toMatch(/authorization|gsk_/i);
    expect(JSON.parse(String(net.calls[0]?.init?.body))).toMatchObject({ model: 'openai/gpt-oss-120b', reasoning_effort: 'low' });
    expect(budget.view()).toMatchObject({ requests: 1, tokens: 640, requestsPerDay: 1000 });
    expect(usage).toEqual([1]);
  });

  it('does not call at all when the budget says no', async () => {
    const { provider, net, budget } = setup(200, {});
    budget.rejectKey();
    await expect(provider.complete(request)).rejects.toBeInstanceOf(GroqBudgetError);
    expect(net.calls).toHaveLength(0);
  });

  it('pauses on 429 and stops on a rejected key', async () => {
    const limited = setup(429, { error: { message: 'Rate limit reached' } }, { 'retry-after': '7' });
    await expect(limited.provider.complete(request)).rejects.toMatchObject({ reason: 'paused' });
    expect(limited.budget.check(10)).toBe('paused');
    limited.clock.now += 7001;
    expect(limited.budget.check(10)).toBeNull();

    const bad = setup(401, { error: { message: 'Invalid API Key' } });
    await expect(bad.provider.complete(request)).rejects.toMatchObject({ reason: 'key' });
    expect(bad.budget.check(0)).toBe('key');
  });

  it('counts a Groq 400 but not an unreachable proxy', async () => {
    const invalid = setup(400, { error: { message: 'json_validate_failed' } });
    await expect(invalid.provider.complete(request)).rejects.toThrow('json_validate_failed');
    expect(invalid.budget.view().requests).toBe(1);
    const down = setup(502, { error: { message: 'Groq unreachable' } });
    await expect(down.provider.complete(request)).rejects.toThrow('unreachable');
    expect(down.budget.view().requests).toBe(0);
  });
});

describe('Groq key helpers', () => {
  it('reads the key status without ever receiving the key', async () => {
    expect(await groqKeyStatus(fakeFetch(200, { configured: true, source: 'settings' }).impl)).toBe('settings');
    expect(await groqKeyStatus(fakeFetch(200, { configured: true, source: 'env' }).impl)).toBe('env');
    expect(await groqKeyStatus(fakeFetch(200, { configured: false, source: null }).impl)).toBe('none');
    expect(await groqKeyStatus(fakeFetch(404, {}).impl)).toBeNull();
    expect(await groqKeyStatus(() => Promise.reject(new TypeError('failed to fetch')))).toBeNull();
  });

  it('saves and forgets the key through the local server', async () => {
    const net = fakeFetch(200, { ok: true });
    expect(await saveGroqKey(' gsk_abc ', net.impl)).toBe('ok');
    expect(net.calls[0]).toMatchObject({ url: '/api/groq/key', init: { method: 'POST', body: '{"key":"gsk_abc"}' } });
    expect(await saveGroqKey('x', fakeFetch(400, { ok: false, error: 'rejected' }).impl)).toBe('rejected');
    expect(await saveGroqKey('x', fakeFetch(400, { ok: false, error: 'format' }).impl)).toBe('format');
    expect(await saveGroqKey('x', () => Promise.reject(new TypeError('offline')))).toBe('unreachable');
    expect(await forgetGroqKey(fakeFetch(200, { ok: true }).impl)).toBe(true);
  });
});
