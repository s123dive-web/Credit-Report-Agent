// The web server: the built site from dist/, and the three fixed tasks under /api/. Nothing else is served.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { gzipSync } from 'node:zlib';
import readRepair from '../api/read-repair.js';
import review from '../api/review.js';
import writeLetter from '../api/write-letter.js';

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=63072000',
};
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2',
};
type Task = { fetch(r: Request): Promise<Response> };
const TASKS = new Map<string, Task>([
  ['/api/read-repair', readRepair], ['/api/review', review], ['/api/write-letter', writeLetter],
]);

interface File { body: Buffer; gzip: Buffer | null; headers: Record<string, string> }
/** Every file is read once at the start, so a request can only ever name one of these. */
function load(root: string): Map<string, File> {
  const files = new Map<string, File>();
  const walk = (dir: string, url: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path, `${url}${name}/`);
        continue;
      }
      const ext = extname(name);
      const body = readFileSync(path);
      files.set(url + name, {
        body,
        gzip: ext === '.woff2' ? null : gzipSync(body),
        headers: {
          'Content-Type': TYPES[ext] ?? 'application/octet-stream',
          // Names under assets/ change with their content. The page itself must always be fresh.
          'Cache-Control': url === '/assets/' ? 'public, max-age=31536000, immutable' : 'no-cache',
          Vary: 'Accept-Encoding',
        },
      });
    }
  };
  walk(root, '/');
  files.set('/', files.get('/index.html')!);
  return files;
}

/**
 * Google's load balancer adds "client, balancer" to the end of this header; anything before that is whatever the client typed.
 * https://docs.cloud.google.com/load-balancing/docs/https
 */
export function clientAddress(forwarded: string | undefined, socket: string | undefined): string {
  const parts = (forwarded ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.at(-2) ?? parts[0] ?? socket ?? 'unknown';
}

async function runTask(task: Task, path: string, req: IncomingMessage, res: ServerResponse) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  headers.set('x-forwarded-for', clientAddress(headers.get('x-forwarded-for') ?? undefined, req.socket.remoteAddress));
  const gone = new AbortController();
  res.on('close', () => { if (!res.writableFinished) gone.abort(); });
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const reply = await task.fetch(new Request(`http://${req.headers.host ?? 'localhost'}${path}`, {
    method: req.method!, headers, signal: gone.signal,
    ...(hasBody ? { body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: 'half' } : {}),
  } as RequestInit));
  res.writeHead(reply.status, { ...SECURITY_HEADERS, ...Object.fromEntries(reply.headers) });
  res.end(await reply.text());
}

export function makeServer(root: string): Server {
  if (!existsSync(join(root, 'index.html'))) throw new Error('dist/ is missing. Run "npm run build" first.');
  const files = load(root);
  const plain = (res: ServerResponse, status: number, text: string) =>
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end(text);
  return createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]!;
    const task = TASKS.get(path);
    if (task) {
      runTask(task, path, req, res).catch(() => {
        // The path is one of three fixed names, so nothing personal is logged.
        console.log(JSON.stringify({ task: path, code: 'server' }));
        if (!res.headersSent) plain(res, 500, 'Error');
        else res.destroy();
      });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return void plain(res, 405, 'Not allowed');
    const file = files.get(path);
    if (!file) return void plain(res, 404, 'Not found');
    const zip = file.gzip && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) ? file.gzip : null;
    const body = zip ?? file.body;
    res.writeHead(200, {
      ...SECURITY_HEADERS, ...file.headers, 'Content-Length': body.length, ...(zip ? { 'Content-Encoding': 'gzip' } : {}),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}
