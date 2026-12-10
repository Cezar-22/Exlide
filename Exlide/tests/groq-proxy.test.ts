import { describe, expect, it } from 'vitest';
import { handleGroq, type KeyStore, type ProxyRequest } from '../server/groq-proxy.ts';

const KEY = 'gsk_' + 'A'.repeat(40);

function memoryStore(initial: string | null = null): KeyStore & { key: string | null } {
  const store = {
    key: initial,
    read: () => Promise.resolve(store.key),
    write: (k: string) => Promise.resolve(void (store.key = k)),
    remove: () => Promise.resolve(void (store.key = null)),
  };
  return store;
}

/** Fake Groq: records calls, answers by path. */
function fakeGroq(modelsStatus = 200) {
  const calls: Array<{ url: string; auth: string | null; body: string | null }> = [];
  const impl: typeof fetch = (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, auth: headers.get('authorization'), body: typeof init?.body === 'string' ? init.body : null });
    if (url.endsWith('/models')) return Promise.resolve(new Response('{"data":[]}', { status: modelsStatus }));
    return Promise.resolve(
      new Response('{"choices":[{"message":{"content":"{}"}}]}', {
        status: 200,
        headers: { 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-remaining-tokens': '7000', 'x-secret': 'no' },
      }),
    );
  };
  return { calls, impl };
}

const page = (over: Partial<ProxyRequest>): ProxyRequest => ({
  method: 'POST',
  path: '/api/groq/chat/completions',
  origin: 'http://localhost:5173',
  host: 'localhost:5173',
  contentType: 'application/json',
  body: '{"model":"m","messages":[]}',
  ...over,
});

describe('Groq key proxy', () => {
  it('ignores other paths and reports whether a key is set, never the key itself', async () => {
    const deps = { store: memoryStore(), envKey: null, fetch: fakeGroq().impl };
    expect(await handleGroq(page({ path: '/index.html' }), deps)).toBeNull();
    const none = await handleGroq(page({ method: 'GET', path: '/api/groq/status', origin: null }), deps);
    expect(JSON.parse(none?.body ?? '')).toEqual({ configured: false, source: null });
    const env = await handleGroq(page({ method: 'GET', path: '/api/groq/status' }), { ...deps, envKey: KEY });
    expect(JSON.parse(env?.body ?? '')).toEqual({ configured: true, source: 'env' });
    expect(env?.body).not.toContain('gsk_');
  });

  it('tests a key with Groq before saving it', async () => {
    const store = memoryStore();
    const groq = fakeGroq(200);
    const saved = await handleGroq(page({ path: '/api/groq/key', body: JSON.stringify({ key: ` ${KEY} ` }) }), { store, envKey: null, fetch: groq.impl });
    expect(saved?.status).toBe(200);
    expect(store.key).toBe(KEY);
    expect(groq.calls[0]).toMatchObject({ url: 'https://api.groq.com/openai/v1/models', auth: `Bearer ${KEY}` });

    const bad = memoryStore();
    const rejected = await handleGroq(page({ path: '/api/groq/key', body: JSON.stringify({ key: KEY }) }), { store: bad, envKey: null, fetch: fakeGroq(401).impl });
    expect(JSON.parse(rejected?.body ?? '')).toEqual({ ok: false, error: 'rejected' });
    expect(bad.key).toBeNull();
    const format = await handleGroq(page({ path: '/api/groq/key', body: '{"key":"sk-not-groq"}' }), { store: bad, envKey: null, fetch: groq.impl });
    expect(JSON.parse(format?.body ?? '')).toEqual({ ok: false, error: 'format' });

    const removed = await handleGroq(page({ method: 'DELETE', path: '/api/groq/key', body: '' }), { store, envKey: null, fetch: groq.impl });
    expect(removed?.status).toBe(200);
    expect(store.key).toBeNull();
  });

  it('forwards chat with the key and passes back only the limit headers', async () => {
    const groq = fakeGroq();
    const reply = await handleGroq(page({}), { store: memoryStore(KEY), envKey: 'gsk_' + 'B'.repeat(40), fetch: groq.impl });
    expect(reply?.status).toBe(200);
    expect(groq.calls[0]).toMatchObject({ url: 'https://api.groq.com/openai/v1/chat/completions', auth: `Bearer ${KEY}`, body: '{"model":"m","messages":[]}' });
    expect(reply?.headers).toMatchObject({ 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-remaining-tokens': '7000' });
    expect(reply?.headers['x-secret']).toBeUndefined();
    const noKey = await handleGroq(page({}), { store: memoryStore(), envKey: null, fetch: groq.impl });
    expect(noKey?.status).toBe(401);
  });

  it('refuses other sites, non-JSON bodies and unknown routes', async () => {
    const groq = fakeGroq();
    const deps = { store: memoryStore(KEY), envKey: null, fetch: groq.impl };
    expect((await handleGroq(page({ origin: 'https://evil.example' }), deps))?.status).toBe(403);
    expect((await handleGroq(page({ origin: null }), deps))?.status).toBe(403);
    expect((await handleGroq(page({ host: 'evil.example:80', origin: 'http://evil.example:80' }), deps))?.status).toBe(403);
    expect((await handleGroq(page({ contentType: 'text/plain' }), deps))?.status).toBe(415);
    expect((await handleGroq(page({ path: '/api/groq/models' }), deps))?.status).toBe(404);
    expect((await handleGroq(page({ body: 'x'.repeat(70_000) }), deps))?.status).toBe(413);
    expect(groq.calls).toHaveLength(0);
  });
});
