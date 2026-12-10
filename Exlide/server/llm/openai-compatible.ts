// Server-side client for OpenAI-compatible chat APIs (Groq). Needs an API
// key, so it only ever runs in Node: the replay script. The browser uses
// src/adapters/llm/groq.ts through the local key proxy instead. Never
// import this from src/.

import { buildChatBody, GROQ_MODEL, readChatReply } from '../../src/core/openai-chat.ts';
import type { LlmProvider, LlmRequest } from '../../src/core/providers.ts';

export interface OpenAiCompatibleOptions {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name: string;
  private readonly options: OpenAiCompatibleOptions;

  constructor(options: OpenAiCompatibleOptions) {
    this.options = { ...options, baseUrl: options.baseUrl.replace(/\/+$/, '') };
    this.name = `${options.name}:${options.model}`;
  }

  async complete(request: LlmRequest): Promise<string> {
    const { baseUrl, apiKey, model } = this.options;
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(request.timeoutMs),
      body: JSON.stringify(buildChatBody(request, model)),
    });
    const reply = readChatReply(await response.json());
    if (!response.ok) throw new Error(`${this.name} HTTP ${response.status}: ${reply.error ?? 'unknown error'}`);
    if (reply.content === null) throw new Error(`${this.name} reply had no message content`);
    return reply.content;
  }
}

export const GROQ_DEFAULTS = {
  name: 'groq',
  baseUrl: 'https://api.groq.com/openai/v1',
  model: GROQ_MODEL,
} as const;
