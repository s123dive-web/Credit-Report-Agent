import react from '@vitejs/plugin-react';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { SECURITY_HEADERS } from './server/headers.ts';

/** `npm run dev` serves the real tasks in api/, as server/ does on the live site. */
const api: Plugin = {
  name: 'local-api',
  configureServer(server) {
    server.middlewares.use('/api', (req, res, next) => {
      const name = /^\/([a-z-]+)$/.exec(req.url ?? '')?.[1];
      if (!name) return next();
      void (async () => {
        const { default: fn } = await server.ssrLoadModule(`/api/${name}.ts`) as { default: { fetch(r: Request): Promise<Response> } };
        const body = req.method === 'GET' || req.method === 'HEAD' ? null : Readable.toWeb(req) as ReadableStream<Uint8Array>;
        const reply = await fn.fetch(new Request(`http://${req.headers.host}/api/${name}`, {
          method: req.method!, headers: req.headers as Record<string, string>, body: body as BodyInit | null, duplex: 'half',
        } as RequestInit));
        res.writeHead(reply.status, Object.fromEntries(reply.headers));
        res.end(await reply.text());
      })().catch(next);
    });
  },
};

/** A host such as GitHub Pages cannot send our headers. `frame-ancestors` is the one rule a page cannot carry itself. */
const headersInPage: Plugin = {
  name: 'headers-in-page',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: SECURITY_HEADERS['Content-Security-Policy']!.replace(/; frame-ancestors [^;]*/, ''),
    } },
    { tag: 'meta', attrs: { name: 'referrer', content: SECURITY_HEADERS['Referrer-Policy']! } },
  ],
};

/** Cloudflare serves the built files itself and reads their headers from this file. */
const headersFile: Plugin = {
  name: 'headers-file',
  apply: (_, { mode }) => mode === 'cloudflare',
  generateBundle() {
    const lines = Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`);
    this.emitFile({ type: 'asset', fileName: '_headers',
      source: ['/*', ...lines, '/assets/*', '  Cache-Control: public, max-age=31536000, immutable', ''].join('\n') });
  },
};

export default defineConfig({
  // Relative, so the same files work at the root of a site and under /Credit-Report-Agent/.
  base: './',
  plugins: [react(), api, headersInPage, headersFile],
  test: { include: ['tests/{unit,answer-key}/**/*.test.ts'] },
});
