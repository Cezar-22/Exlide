// Request and reply shapes of OpenAI-compatible chat APIs (Groq). Shared by
// the browser's Groq provider (through the local key proxy) and the Node
// replay script, so both send exactly the same request. Pure: no fetch here.

import { pick } from './json.ts';
import type { LlmRequest } from './providers.ts';

/** Groq's best model with strict json_schema output (checked 2026-12-10). */
export const GROQ_MODEL = 'openai/gpt-oss-120b';

export function buildChatBody(request: LlmRequest, model: string): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    temperature: request.temperature,
    max_completion_tokens: request.maxTokens,
    messages: [
      { role: 'system', content: request.system },
      { role: 'user', content: request.user },
    ],
  };
  if (request.jsonSchema) {
    body['response_format'] = {
      type: 'json_schema',
      json_schema: { name: 'reply', strict: true, schema: request.jsonSchema },
    };
  }
  if (model.startsWith('openai/gpt-oss')) {
    // gpt-oss always reasons first. Low effort keeps replies fast and cheap on the
    // free token budget; the reasoning text is not sent back.
    body['reasoning_effort'] = 'low';
    body['include_reasoning'] = false;
  }
  return body;
}

export interface ChatReply {
  content: string | null;
  /** usage.total_tokens: prompt + completion (reasoning included). */
  totalTokens: number | null;
  error: string | null;
}

export function readChatReply(body: unknown): ChatReply {
  const content = pick(body, 'choices', 0, 'message', 'content');
  const tokens = pick(body, 'usage', 'total_tokens');
  const error = pick(body, 'error', 'message');
  return {
    content: typeof content === 'string' ? content : null,
    totalTokens: typeof tokens === 'number' ? tokens : null,
    error: typeof error === 'string' ? error : null,
  };
}

/**
 * Groq's limit headers. Per Groq's docs the "requests" ones are per DAY and
 * the "tokens" ones per MINUTE. null = header missing.
 */
export interface RateLimits {
  requestsPerDay: number | null;
  requestsLeftToday: number | null;
  tokensPerMinute: number | null;
  tokensLeftThisMinute: number | null;
  /** From retry-after (only on a 429), in milliseconds. */
  retryAfterMs: number | null;
}

/** Groq durations: "2m59.56s", "7.66s", "1h2m3s", "250ms"; or plain seconds. */
export function parseDurationMs(text: string): number | null {
  const trimmed = text.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const parts = trimmed.match(/(\d+(?:\.\d+)?)(ms|h|m|s)/g);
  if (!parts || parts.join('') !== trimmed) return null;
  const unit: Record<string, number> = { h: 3_600_000, m: 60_000, s: 1000, ms: 1 };
  let total = 0;
  for (const part of parts) {
    const match = /^(\d+(?:\.\d+)?)(ms|h|m|s)$/.exec(part);
    if (!match?.[1] || !match[2]) return null;
    total += Number(match[1]) * (unit[match[2]] ?? 0);
  }
  return Math.round(total);
}

export function readRateLimits(header: (name: string) => string | null): RateLimits {
  const number = (name: string) => {
    const value = header(name);
    if (value === null || value.trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const retryAfter = header('retry-after');
  return {
    requestsPerDay: number('x-ratelimit-limit-requests'),
    requestsLeftToday: number('x-ratelimit-remaining-requests'),
    tokensPerMinute: number('x-ratelimit-limit-tokens'),
    tokensLeftThisMinute: number('x-ratelimit-remaining-tokens'),
    retryAfterMs: retryAfter === null ? null : parseDurationMs(retryAfter),
  };
}
