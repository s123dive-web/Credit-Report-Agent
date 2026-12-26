import react from '@vitejs/plugin-react';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import vercel from './vercel.json' with { type: 'json' };

// The preview server sends the same security headers as the live site, so the browser tests run under them.
const headers = Object.fromEntries(vercel.headers[0]!.headers.map((h) => [h.key, h.value]));

/** `npm run dev` serves the real functions in api/, as Vercel would. */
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

export default defineConfig({
  plugins: [react(), api],
  preview: { headers },
  test: { include: ['tests/{unit,answer-key}/**/*.test.ts'] },
});
