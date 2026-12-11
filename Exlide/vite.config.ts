/// <reference types="vitest/config" />
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { fileKeyStore, handleGroq } from './server/groq-proxy.ts';

// Only these env vars reach client code. Anything else in .env (API keys in
// particular) stays on the server side. Never add a *_KEY name here.
const PUBLIC_ENV = [
  'STT_PROVIDER',
  'STT_LANG',
  'LLM_PROVIDER',
  'LLM_MODEL',
  'OLLAMA_URL',
  'PROXY_URL',
  'DIRECTOR_INTERVAL_MS',
  'IMAGE_PROVIDER',
  'GROQ_MODEL', // a model name, not a secret: the Groq key never goes in this list
  'DEBUG',
] as const;

/**
 * `npm run build:single`: inlines the JS and CSS bundles into index.html so
 * the browser app is one file that opens from disk (file://) with no server.
 */
function inlineIntoHtml(): Plugin {
  return {
    name: 'exlide-inline-into-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = Object.values(bundle).find((f) => f.type === 'asset' && f.fileName.endsWith('.html'));
      if (!html || html.type !== 'asset') return;
      let source = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk' && file.isEntry) {
          const code = file.code.replace(/<\/script/gi, '<\\/script');
          source = source.replace(
            new RegExp(`<script[^>]*src="[^"]*${escapeRegExp(file.fileName)}"[^>]*></script>`),
            () => `<script type="module">${code}</script>`,
          );
          delete bundle[name];
        } else if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          const css = String(file.source).replace(/<\/style/gi, '<\\/style');
          source = source.replace(
            new RegExp(`<link[^>]*href="[^"]*${escapeRegExp(file.fileName)}"[^>]*>`),
            () => `<style>${css}</style>`,
          );
          delete bundle[name];
        }
      }
      html.source = source;
    },
  };
}

/**
 * The Groq key proxy (server/groq-proxy.ts) inside the dev and preview
 * servers, so `npm run dev` works like the installed app. The key comes from
 * Settings (saved to %LOCALAPPDATA%\Exlide\groq-key.txt) or GROQ_API_KEY in .env,
 * and stays on the server side.
 */
function groqProxy(envKey: string | null): Plugin {
  const store = fileKeyStore();
  // EXLIDE_GROQ_URL is for testing against a local fake Groq only.
  const testUrl = process.env['EXLIDE_GROQ_URL'] ?? '';
  const upstream = /^http:\/\/127\.0\.0\.1:\d+(\/.*)?$/.test(testUrl) ? testUrl : undefined;
  const header = (req: IncomingMessage, name: string) => {
    const value = req.headers[name];
    return typeof value === 'string' ? value : null;
  };
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = (req.url ?? '').split('?')[0] ?? '';
    if (!path.startsWith('/api/groq/')) {
      next();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      void handleGroq(
        {
          method: req.method ?? 'GET',
          path,
          origin: header(req, 'origin'),
          host: header(req, 'host'),
          contentType: header(req, 'content-type'),
          body: Buffer.concat(chunks).toString('utf8'),
        },
        { store, envKey, fetch, ...(upstream ? { upstream } : {}) },
      ).then((reply) => {
        if (reply === null) {
          next();
          return;
        }
        res.writeHead(reply.status, reply.headers);
        res.end(reply.body);
      });
    });
  };
  return {
    name: 'exlide-groq-proxy',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const publicEnv: Record<string, string> = {};
  for (const name of PUBLIC_ENV) {
    const value = env[name];
    if (value !== undefined && value !== '') publicEnv[name] = value;
  }
  const single = mode === 'single';
  return {
    base: './',
    clearScreen: false,
    define: {
      __EXLIDE_ENV__: JSON.stringify(publicEnv),
      __EXLIDE_VERSION__: JSON.stringify(process.env['npm_package_version'] ?? '0.1.0'),
    },
    plugins: single ? [inlineIntoHtml()] : [groqProxy(env['GROQ_API_KEY'] || null)],
    build: single
      ? { outDir: 'dist-single', cssCodeSplit: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER, modulePreload: false }
      : {},
    server: {
      port: 5173,
      strictPort: true,
    },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
    },
  };
});
