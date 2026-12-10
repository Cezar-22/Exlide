// Runtime configuration for the browser / Tauri app, built from the
// whitelisted env vars in vite.config.ts. No secrets ever pass through here.

import { GROQ_MODEL } from './core/openai-chat.ts';

export type SttProviderName = 'webspeech' | 'mock';
export type LlmProviderName = 'ollama' | 'proxy' | 'mock';
export type ImageProviderName = 'wikimedia' | 'openverse' | 'none';

export interface AppConfig {
  sttProvider: SttProviderName;
  /** BCP-47 speech language, e.g. en-US, en-GB, ro-RO. */
  sttLang: string;
  llmProvider: LlmProviderName;
  llmModel: string;
  ollamaUrl: string;
  proxyUrl: string;
  directorIntervalMs: number;
  /** Stock pictures on slides with 3+ bullets; 'none' turns them off. */
  imageProvider: ImageProviderName;
  /** Model of the optional Groq assistant (the key is on the local server, never here). */
  groqModel: string;
  debug: boolean;
}

const STT_NAMES: readonly SttProviderName[] = ['webspeech', 'mock'];
const LLM_NAMES: readonly LlmProviderName[] = ['ollama', 'proxy', 'mock'];
const IMAGE_NAMES: readonly ImageProviderName[] = ['wikimedia', 'openverse', 'none'];

function pick<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.find((name) => name === value) ?? fallback;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function readConfig(env: Readonly<Record<string, string>>): AppConfig {
  return {
    sttProvider: pick(env['STT_PROVIDER'], STT_NAMES, 'webspeech'),
    sttLang: env['STT_LANG'] || 'en-US',
    llmProvider: pick(env['LLM_PROVIDER'], LLM_NAMES, 'ollama'),
    llmModel: env['LLM_MODEL'] ?? '',
    ollamaUrl: env['OLLAMA_URL'] ?? 'http://127.0.0.1:11434',
    proxyUrl: env['PROXY_URL'] ?? 'http://127.0.0.1:8787',
    directorIntervalMs: positiveInt(env['DIRECTOR_INTERVAL_MS'], 6000),
    imageProvider: pick(env['IMAGE_PROVIDER'], IMAGE_NAMES, 'wikimedia'),
    groqModel: env['GROQ_MODEL'] || GROQ_MODEL,
    debug: env['DEBUG'] !== 'false',
  };
}
