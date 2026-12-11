import { describe, expect, it } from 'vitest';
import { readConfig } from '../src/config.ts';
import {
  applySettings,
  defaultSettings,
  GROQ_USAGE_KEY,
  groqRoles,
  loadGroqUsage,
  loadSettings,
  saveGroqUsage,
  saveSettings,
  SETTINGS_KEY,
  type KeyValueStore,
} from '../src/settings.ts';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

const config = readConfig({ STT_LANG: 'en-US', DIRECTOR_INTERVAL_MS: '5000', LLM_MODEL: 'qwen3:8b' });
const defaults = defaultSettings(config);

describe('settings', () => {
  it('defaults come from the env config', () => {
    expect(defaults).toEqual({ sttLang: 'en-US', directorIntervalMs: 5000, llmModel: 'qwen3:8b', groqMode: 'all', groqDailyRequests: 100 });
  });

  it('round-trips through storage and overrides the config', () => {
    const store = memoryStore();
    const chosen = { sttLang: 'ro-RO', directorIntervalMs: 8000, llmModel: 'qwen3:4b', groqMode: 'notes' as const, groqDailyRequests: 300 };
    expect(saveSettings(store, chosen)).toBe(true);
    const loaded = loadSettings(store, defaults);
    expect(loaded).toEqual(chosen);
    expect(applySettings(config, loaded)).toMatchObject({ sttLang: 'ro-RO', directorIntervalMs: 8000, llmModel: 'qwen3:4b', llmProvider: 'ollama' });
  });

  it('ignores corrupt or out-of-range values field by field', () => {
    const store = memoryStore({
      [SETTINGS_KEY]: JSON.stringify({ sttLang: 'not a lang', directorIntervalMs: 50, llmModel: 'qwen3:4b', groqMode: 'max', groqDailyRequests: 5000 }),
    });
    expect(loadSettings(store, defaults)).toEqual({ ...defaults, llmModel: 'qwen3:4b' });
    expect(loadSettings(memoryStore({ [SETTINGS_KEY]: '{oops' }), defaults)).toEqual(defaults);
  });

  it('only keeps English or Romanian, and maps other codes from .env', () => {
    const store = memoryStore({ [SETTINGS_KEY]: JSON.stringify({ sttLang: 'de-DE' }) });
    expect(loadSettings(store, defaults).sttLang).toBe('en-US');
    expect(defaultSettings(readConfig({ STT_LANG: 'en-GB' })).sttLang).toBe('en-US');
    expect(defaultSettings(readConfig({ STT_LANG: 'ro' })).sttLang).toBe('ro-RO');
  });

  it('Groq modes and the usage kept between lessons', () => {
    expect(groqRoles('all')).toEqual({ polish: true, steering: true, summary: true });
    expect(groqRoles('notes')).toEqual({ polish: false, steering: true, summary: true });
    expect(groqRoles('off')).toBeNull();
    const store = memoryStore();
    expect(loadGroqUsage(store)).toBeNull();
    saveGroqUsage(store, { day: '2026-12-10', requests: 12, tokens: 9000, requestsPerDay: 1000, tokensPerMinute: 8000 });
    expect(loadGroqUsage(store)).toEqual({ day: '2026-12-10', requests: 12, tokens: 9000, requestsPerDay: 1000, tokensPerMinute: 8000 });
    store.data[GROQ_USAGE_KEY] = JSON.stringify({ day: 'today', requests: -1, tokens: 0 });
    expect(loadGroqUsage(store)).toBeNull();
    store.data[GROQ_USAGE_KEY] = '{oops';
    expect(loadGroqUsage(store)).toBeNull();
  });

  it('works when storage is missing or throws', () => {
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadSettings(null, defaults)).toEqual(defaults);
    expect(loadSettings(throwing, defaults)).toEqual(defaults);
    expect(saveSettings(throwing, defaults)).toBe(false);
    expect(saveSettings(null, defaults)).toBe(false);
  });
});
