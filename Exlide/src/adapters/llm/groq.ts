// The Groq assistant's provider in the browser. It never holds the key: it
// calls the local Exlide server's same-origin proxy (/api/groq/*, see
// server/groq-proxy.ts and installer/server.ps1), which adds the key.
// Every call is checked against the GroqBudget first, and Groq's limit
// headers from each reply feed the budget back.

import { estimateTokens, GroqBudgetError, type GroqBudget } from '../../core/groq-budget.ts';
import { buildChatBody, readChatReply, readRateLimits } from '../../core/openai-chat.ts';
import type { LlmProvider, LlmRequest } from '../../core/providers.ts';

const API = '/api/groq';

export interface GroqProviderOptions {
  model: string;
  budget: GroqBudget;
  /** After every reply that counted against the limits (to save and show today's use). */
  onUsage?: (budget: GroqBudget) => void;
  fetch?: typeof fetch;
}

export class GroqProvider implements LlmProvider {
  readonly name: string;
  private readonly options: GroqProviderOptions;
  private readonly fetch: typeof fetch;

  constructor(options: GroqProviderOptions) {
    this.options = options;
    this.name = `groq:${options.model}`;
    // Bound: calling a detached window.fetch throws "Illegal invocation".
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
  }

  async complete(request: LlmRequest): Promise<string> {
    const { budget, model, onUsage } = this.options;
    // Groq counts the prompt plus the most the reply may use.
    const estimate = estimateTokens(request.system + request.user) + request.maxTokens;
    const block = budget.check(estimate);
    if (block !== null) throw new GroqBudgetError(block);

    const response = await this.fetch(`${API}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildChatBody(request, model)),
      signal: AbortSignal.timeout(request.timeoutMs),
    });
    const limits = readRateLimits((name) => response.headers.get(name));
    const reply = readChatReply(await response.json().catch(() => null));

    if (response.status === 429) {
      budget.rateLimited(limits);
      onUsage?.(budget);
      throw new GroqBudgetError('paused');
    }
    if (response.status === 401 || response.status === 403) {
      budget.rejectKey();
      onUsage?.(budget);
      throw new GroqBudgetError('key');
    }
    if (response.status >= 500) throw new Error(`${this.name} HTTP ${response.status}: ${reply.error ?? 'unreachable'}`);
    // A 4xx from Groq (e.g. output that broke the schema) still counts against the limits.
    budget.record(reply.totalTokens ?? estimate, limits);
    onUsage?.(budget);
    if (!response.ok) throw new Error(`${this.name} HTTP ${response.status}: ${reply.error ?? 'error'}`);
    if (reply.content === null) throw new Error(`${this.name} reply had no message content`);
    return reply.content;
  }
}

export type KeySource = 'settings' | 'env' | null;
export type SaveKeyResult = 'ok' | 'format' | 'rejected' | 'unreachable';

/** Whether the local server has a Groq key; null if there is no Exlide server (page opened as a file). */
export async function groqKeyStatus(fetcher: typeof fetch = fetch): Promise<KeySource | 'none' | null> {
  try {
    const response = await fetcher(`${API}/status`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { configured?: unknown; source?: unknown };
    if (body.configured !== true) return 'none';
    return body.source === 'env' ? 'env' : 'settings';
  } catch {
    return null;
  }
}

/** Sends a key to the local server, which tests it with Groq and keeps it. The page does not keep it. */
export async function saveGroqKey(key: string, fetcher: typeof fetch = fetch): Promise<SaveKeyResult> {
  try {
    const response = await fetcher(`${API}/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: key.trim() }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: unknown; error?: unknown };
    if (body.ok === true) return 'ok';
    return body.error === 'format' || body.error === 'rejected' ? body.error : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export async function forgetGroqKey(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher(`${API}/key`, { method: 'DELETE', signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}
