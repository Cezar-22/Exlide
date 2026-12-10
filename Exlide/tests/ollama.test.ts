import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_OLLAMA_MODEL, OllamaProvider } from '../src/adapters/llm/ollama.ts';
import type { LlmRequest } from '../src/core/providers.ts';

const REQUEST: LlmRequest = { system: 's', user: 'u', jsonSchema: null, temperature: 0.2, maxTokens: 100, timeoutMs: 5000 };
const REPLY = { message: { content: '{"operations":[{"op":"no_change"}]}' } };

/** Fake Ollama: /api/show answers with `capabilities` (or fails), /api/chat records each body. */
function fakeOllama(capabilities: string[] | 'fail') {
  const chats: Array<Record<string, unknown>> = [];
  let shows = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/show')) {
      shows += 1;
      if (capabilities === 'fail') return new Response('{"error":"model not found"}', { status: 404 });
      return Response.json({ capabilities });
    }
    chats.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return Response.json(REPLY);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { chats, shows: () => shows };
}

afterEach(() => vi.unstubAllGlobals());

describe('OllamaProvider', () => {
  it('defaults to qwen3:8b', () => {
    expect(DEFAULT_OLLAMA_MODEL).toBe('qwen3:8b');
    expect(new OllamaProvider().name).toBe('ollama:qwen3:8b');
  });

  it('turns thinking off for a thinking model and asks for capabilities only once', async () => {
    const ollama = fakeOllama(['completion', 'tools', 'thinking']);
    const provider = new OllamaProvider({ model: 'qwen3:8b' });
    expect(await provider.complete(REQUEST)).toBe(REPLY.message.content);
    await provider.complete(REQUEST);
    expect(ollama.chats.map((c) => c['think'])).toEqual([false, false]);
    expect(ollama.shows()).toBe(1);
  });

  it('sends no think flag to a model without thinking', async () => {
    const ollama = fakeOllama(['completion']);
    await new OllamaProvider({ model: 'gemma3:4b' }).complete(REQUEST);
    expect(ollama.chats[0]).not.toHaveProperty('think');
  });

  it('asks again on the next call when the capability check failed', async () => {
    const ollama = fakeOllama('fail');
    const provider = new OllamaProvider({ model: 'qwen3:8b' });
    await provider.complete(REQUEST);
    await provider.complete(REQUEST);
    expect(ollama.chats[0]).not.toHaveProperty('think');
    expect(ollama.shows()).toBe(2);
  });
});
