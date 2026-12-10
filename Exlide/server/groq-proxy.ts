// Local key proxy for the Groq assistant (Node: the Vite dev and preview
// servers). The installed app has the same endpoints in installer/server.ps1.
// The page never sees the key: it calls these same-origin endpoints and the
// proxy adds the key on the way to Groq.
//
//   GET    /api/groq/status            {"configured":bool,"source":"settings"|"env"|null}
//   POST   /api/groq/key               {"key":"gsk_..."} -> tested against Groq, then saved
//   DELETE /api/groq/key               forget the saved key
//   POST   /api/groq/chat/completions  forwarded to Groq with the key; Groq's limit headers come back
//
// Only this computer's Exlide page may use it: every request that changes or
// spends something must come from the page's own origin (other sites open in
// the same browser get 403), and must be JSON (so a cross-site form can't send it).

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const GROQ_UPSTREAM = 'https://api.groq.com/openai/v1';
export const KEY_PATTERN = /^gsk_[A-Za-z0-9]{20,120}$/;
const MAX_BODY = 64 * 1024;
const PASSED_HEADERS = [
  'x-ratelimit-limit-requests',
  'x-ratelimit-remaining-requests',
  'x-ratelimit-reset-requests',
  'x-ratelimit-limit-tokens',
  'x-ratelimit-remaining-tokens',
  'x-ratelimit-reset-tokens',
  'retry-after',
];

export interface ProxyRequest {
  method: string;
  /** Path without the query string. */
  path: string;
  origin: string | null;
  /** Host header, e.g. "localhost:5173". */
  host: string | null;
  contentType: string | null;
  body: string;
}

export interface ProxyResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface KeyStore {
  read(): Promise<string | null>;
  write(key: string): Promise<void>;
  remove(): Promise<void>;
}

export interface ProxyDeps {
  store: KeyStore;
  /** GROQ_API_KEY from the environment (.env in development); used when no key was saved in Settings. */
  envKey: string | null;
  fetch: typeof fetch;
  upstream?: string;
}

/** %LOCALAPPDATA%\Exlide\groq-key.txt (the installed app's server uses the same file). */
export function defaultKeyPath(): string {
  const base = process.env['LOCALAPPDATA'] ?? join(homedir(), '.local', 'share');
  return join(base, 'Exlide', 'groq-key.txt');
}

export function fileKeyStore(path: string = defaultKeyPath()): KeyStore {
  return {
    async read() {
      try {
        const key = (await readFile(path, 'utf8')).trim();
        return KEY_PATTERN.test(key) ? key : null;
      } catch {
        return null;
      }
    },
    async write(key) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, key, { encoding: 'utf8', mode: 0o600 });
    },
    async remove() {
      await rm(path, { force: true });
    },
  };
}

const json = (status: number, value: unknown, headers: Record<string, string> = {}): ProxyResponse => ({
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  body: JSON.stringify(value),
});

/** The page's own origin: only http://localhost:<port> or http://127.0.0.1:<port>. */
function sameOrigin(request: ProxyRequest): boolean {
  if (request.host === null || !/^(localhost|127\.0\.0\.1):\d+$/.test(request.host)) return false;
  return request.origin === `http://${request.host}`;
}

/** Handles /api/groq/*; null for any other path (not ours). */
export async function handleGroq(request: ProxyRequest, deps: ProxyDeps): Promise<ProxyResponse | null> {
  if (!request.path.startsWith('/api/groq/')) return null;
  const upstream = (deps.upstream ?? GROQ_UPSTREAM).replace(/\/+$/, '');
  const route = `${request.method} ${request.path}`;

  if (route === 'GET /api/groq/status') {
    const saved = await deps.store.read();
    const source = saved ? 'settings' : deps.envKey ? 'env' : null;
    return json(200, { configured: source !== null, source });
  }

  const known = ['POST /api/groq/key', 'DELETE /api/groq/key', 'POST /api/groq/chat/completions'];
  if (!known.includes(route)) return json(404, { error: 'not found' });
  if (!sameOrigin(request)) return json(403, { error: 'only the Exlide page may use this' });
  if (request.method === 'POST' && !(request.contentType ?? '').toLowerCase().startsWith('application/json')) {
    return json(415, { error: 'JSON only' });
  }
  if (request.body.length > MAX_BODY) return json(413, { error: 'too large' });

  if (route === 'DELETE /api/groq/key') {
    await deps.store.remove();
    return json(200, { ok: true });
  }

  if (route === 'POST /api/groq/key') {
    let key: unknown;
    try {
      key = (JSON.parse(request.body) as { key?: unknown }).key;
    } catch {
      return json(400, { ok: false, error: 'format' });
    }
    if (typeof key !== 'string' || !KEY_PATTERN.test(key.trim())) return json(400, { ok: false, error: 'format' });
    const candidate = key.trim();
    // Test the key with a free call (the model list) before saving it.
    let status: number;
    try {
      const check = await deps.fetch(`${upstream}/models`, {
        headers: { Authorization: `Bearer ${candidate}` },
        signal: AbortSignal.timeout(10_000),
      });
      status = check.status;
    } catch {
      return json(502, { ok: false, error: 'unreachable' });
    }
    if (status === 401 || status === 403) return json(400, { ok: false, error: 'rejected' });
    if (status !== 200) return json(502, { ok: false, error: 'unreachable' });
    await deps.store.write(candidate);
    return json(200, { ok: true });
  }

  // POST /api/groq/chat/completions
  const key = (await deps.store.read()) ?? deps.envKey;
  if (!key) return json(401, { error: { message: 'No Groq key: add one in Settings.' } });
  try {
    JSON.parse(request.body);
  } catch {
    return json(400, { error: { message: 'body is not JSON' } });
  }
  let reply: Response;
  try {
    reply = await deps.fetch(`${upstream}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: request.body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return json(502, { error: { message: 'Groq unreachable' } });
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  for (const name of PASSED_HEADERS) {
    const value = reply.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  return { status: reply.status, headers, body: await reply.text() };
}
