import { describe, expect, it } from 'vitest';
import { buildChatBody, parseDurationMs, readChatReply, readRateLimits } from '../src/core/openai-chat.ts';

const request = { system: 'S', user: 'U', jsonSchema: { type: 'object' }, temperature: 0.2, maxTokens: 300, timeoutMs: 1000 };

describe('buildChatBody', () => {
  it('uses strict json_schema, and low reasoning for gpt-oss', () => {
    const body = buildChatBody(request, 'openai/gpt-oss-120b');
    expect(body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      max_completion_tokens: 300,
      response_format: { type: 'json_schema', json_schema: { strict: true, schema: { type: 'object' } } },
      reasoning_effort: 'low',
      include_reasoning: false,
    });
    const other = buildChatBody({ ...request, jsonSchema: null }, 'qwen/qwen3.8-27b');
    expect(other['response_format']).toBeUndefined();
    expect(other['reasoning_effort']).toBeUndefined();
  });
});

describe('readChatReply', () => {
  it('reads content, token usage and errors', () => {
    expect(readChatReply({ choices: [{ message: { content: '{}' } }], usage: { total_tokens: 812 } })).toEqual({
      content: '{}',
      totalTokens: 812,
      error: null,
    });
    expect(readChatReply({ error: { message: 'Invalid API Key' } })).toEqual({ content: null, totalTokens: null, error: 'Invalid API Key' });
  });
});

describe('rate limit headers', () => {
  it('parses Groq durations', () => {
    expect(parseDurationMs('2m59.56s')).toBe(179_560);
    expect(parseDurationMs('7.66s')).toBe(7660);
    expect(parseDurationMs('1h2m3s')).toBe(3_723_000);
    expect(parseDurationMs('250ms')).toBe(250);
    expect(parseDurationMs('12')).toBe(12_000);
    expect(parseDurationMs('soon')).toBeNull();
  });

  it('reads the per-day request and per-minute token headers', () => {
    const headers: Record<string, string> = {
      'x-ratelimit-limit-requests': '1000',
      'x-ratelimit-remaining-requests': '987',
      'x-ratelimit-limit-tokens': '8000',
      'x-ratelimit-remaining-tokens': '6400',
      'retry-after': '3',
    };
    expect(readRateLimits((name) => headers[name] ?? null)).toEqual({
      requestsPerDay: 1000,
      requestsLeftToday: 987,
      tokensPerMinute: 8000,
      tokensLeftThisMinute: 6400,
      retryAfterMs: 3000,
    });
    expect(readRateLimits(() => null).requestsPerDay).toBeNull();
  });
});
