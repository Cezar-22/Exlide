// User settings chosen on the landing page (Settings dialog). They override
// the build-time env defaults and are remembered per browser. Storage can be
// missing or throw (private windows, blocked site data), so every access is
// guarded and the app works without it.

import type { AppConfig } from './config.ts';
import type { AssistantRoles } from './core/assistant.ts';
import type { SavedUsage } from './core/groq-budget.ts';
import { isSupportedLanguageCode, langOf, languageOption } from './core/language.ts';

/**
 * The optional Groq assistant. 'all': polishes slides the class has left,
 * takes typed notes and writes a summary at Stop (about 15-25 calls a
 * lesson); 'notes': only typed notes and the summary (about 5). It runs only
 * when the local server has a Groq key.
 */
export type GroqMode = 'all' | 'notes' | 'off';
export const GROQ_MODES: readonly GroqMode[] = ['all', 'notes', 'off'];
/** Daily request caps to choose from (Exlide also stays under 90% of Groq's own limit). */
export const GROQ_DAILY_CHOICES: readonly number[] = [50, 100, 300, 900];

export interface UserSettings {
  /** Lesson language as a BCP-47 code (en-US or ro-RO): speech, slides and app text. */
  sttLang: string;
  /** How often the director looks at new speech. */
  directorIntervalMs: number;
  /** Ollama model name; empty = the configured default. */
  llmModel: string;
  groqMode: GroqMode;
  /** The teacher's own cap on Groq requests a day. */
  groqDailyRequests: number;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SETTINGS_KEY = 'exlide.settings.v1';
export const GROQ_USAGE_KEY = 'exlide.groq-usage.v1';

/** Update-speed choices; labels live in i18n.ts. */
export const SPEEDS: ReadonlyArray<{ ms: number; key: 'speedFast' | 'speedNormal' | 'speedCalm' }> = [
  { ms: 4000, key: 'speedFast' },
  { ms: 6000, key: 'speedNormal' },
  { ms: 8000, key: 'speedCalm' },
];

/** Any language code becomes a supported one (e.g. en-GB from .env -> en-US). */
function supportedCode(code: string): string {
  return isSupportedLanguageCode(code) ? code : languageOption(langOf(code)).code;
}

export function defaultSettings(config: AppConfig): UserSettings {
  return {
    sttLang: supportedCode(config.sttLang),
    directorIntervalMs: config.directorIntervalMs,
    llmModel: config.llmModel,
    groqMode: 'all',
    groqDailyRequests: 100,
  };
}

/** Reads saved settings, ignoring anything missing, malformed or out of range. */
export function loadSettings(store: KeyValueStore | null, defaults: UserSettings): UserSettings {
  let raw: unknown;
  try {
    const text = store?.getItem(SETTINGS_KEY);
    raw = text ? JSON.parse(text) : null;
  } catch {
    return defaults;
  }
  if (typeof raw !== 'object' || raw === null) return defaults;
  const lang: unknown = Reflect.get(raw, 'sttLang');
  const interval: unknown = Reflect.get(raw, 'directorIntervalMs');
  const model: unknown = Reflect.get(raw, 'llmModel');
  const groqMode: unknown = Reflect.get(raw, 'groqMode');
  const groqDaily: unknown = Reflect.get(raw, 'groqDailyRequests');
  return {
    sttLang: typeof lang === 'string' && isSupportedLanguageCode(lang) ? lang : defaults.sttLang,
    directorIntervalMs:
      typeof interval === 'number' && interval >= 2000 && interval <= 30_000 ? interval : defaults.directorIntervalMs,
    llmModel: typeof model === 'string' && /^[\w.:/-]{0,80}$/.test(model) ? model : defaults.llmModel,
    groqMode: GROQ_MODES.find((m) => m === groqMode) ?? defaults.groqMode,
    groqDailyRequests:
      typeof groqDaily === 'number' && GROQ_DAILY_CHOICES.includes(groqDaily) ? groqDaily : defaults.groqDailyRequests,
  };
}

/** Returns false when the browser would not let us save. */
export function saveSettings(store: KeyValueStore | null, settings: UserSettings): boolean {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return store !== null;
  } catch {
    return false;
  }
}

export function applySettings(config: AppConfig, settings: UserSettings): AppConfig {
  return {
    ...config,
    sttLang: settings.sttLang,
    directorIntervalMs: settings.directorIntervalMs,
    llmModel: settings.llmModel,
  };
}

/** What the Groq assistant does in each mode; null = off. */
export function groqRoles(mode: GroqMode): AssistantRoles | null {
  if (mode === 'off') return null;
  return { polish: mode === 'all', steering: true, summary: true };
}

const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

/** Today's Groq use and the last limits Groq reported, remembered between lessons. */
export function loadGroqUsage(store: KeyValueStore | null): SavedUsage | null {
  let raw: unknown;
  try {
    const text = store?.getItem(GROQ_USAGE_KEY);
    raw = text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const day: unknown = Reflect.get(raw, 'day');
  const requests = count(Reflect.get(raw, 'requests'));
  const tokens = count(Reflect.get(raw, 'tokens'));
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || requests === null || tokens === null) return null;
  const usage: SavedUsage = { day, requests, tokens };
  const perDay = count(Reflect.get(raw, 'requestsPerDay'));
  const perMinute = count(Reflect.get(raw, 'tokensPerMinute'));
  if (perDay) usage.requestsPerDay = perDay;
  if (perMinute) usage.tokensPerMinute = perMinute;
  return usage;
}

export function saveGroqUsage(store: KeyValueStore | null, usage: SavedUsage): void {
  try {
    store?.setItem(GROQ_USAGE_KEY, JSON.stringify(usage));
  } catch {
    // Not saved: the next lesson counts from Groq's own headers instead.
  }
}

/** localStorage, or null when the browser blocks it. */
export function browserStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
