// Everything a request passes before it can reach the AI. Logs hold counts and codes, never text.
import { allowed, storeFrom, type Store } from './limits.js';
import { AiError, providersFrom, type Provider } from './providers.js';
import { valid } from './schema.js';
import type { Task } from './tasks.js';

const MAX_BYTES = 24_000;
const TRY_MS = 18_000;
type Env = Record<string, string | undefined>;
export interface Deps {
  env: Env;
  providers?: Provider[];
  store?: Store;
  tryMs?: number;
}

const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const fail = (status: number, code: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { code } }), { status, headers: { ...headers, ...extra } });

function sameOrigin(r: Request): boolean {
  const origin = r.headers.get('origin');
  // Browsers set this themselves and page scripts cannot change it. It also holds behind a proxy that rewrites Host.
  const site = r.headers.get('sec-fetch-site');
  if (site) return !!origin && origin !== 'null' && site === 'same-origin';
  const host = r.headers.get('host') ?? new URL(r.url).host;
  try {
    return !!origin && new URL(origin).host === host;
  } catch {
    return false;
  }
}
/** The browser masks these. If one still arrives, the request is refused rather than passed on. */
const PERSONAL = /[\w.+-]+@[\w-]+\.[\w.-]+|\b[A-Z]{5}\d{4}[A-Z]\b|(?<![\dX*])[6-9]\d{9}(?!\d)/i;

async function readLimited(r: Request): Promise<string | null> {
  if (Number(r.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
  const reader = r.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function run<In, Out>(name: string, task: Task<In, Out>, r: Request, deps: Deps): Promise<Response> {
  const started = Date.now();
  const log = (code: string, tries = 0) => console.log(JSON.stringify({ task: name, code, tries, ms: Date.now() - started }));
  const refuse = (status: number, code: string, extra?: Record<string, string>) => {
    log(code);
    return fail(status, code, extra);
  };
  try {
    if (r.method !== 'POST') return refuse(405, 'method', { allow: 'POST' });
    if (!sameOrigin(r)) return refuse(403, 'origin');
    if (!/^application\/json\b/i.test(r.headers.get('content-type') ?? '')) return refuse(415, 'content_type');
    const text = await readLimited(r);
    if (text === null) return refuse(413, 'too_large');
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return refuse(400, 'bad_request');
    }
    if (!valid(task.input, body) || !task.accepts(body as In)) return refuse(400, 'bad_request');
    const input = body as In;
    const { visitor, run: runId } = body as { visitor: string; run: string };
    const user = JSON.stringify(task.data(input));
    if (PERSONAL.test(user)) return refuse(400, 'not_masked');

    const providers = deps.providers ?? providersFrom(deps.env);
    if (deps.env.AI_ENABLED?.trim().toLowerCase() === 'false' || !providers.length) return refuse(503, 'ai_off');
    const address = r.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    try {
      if (!await allowed(deps.store ?? storeFrom(deps.env), deps.env, { visitor, run: runId, address })) return refuse(429, 'limit');
    } catch {
      // Without a working counter the paid key is not protected, so the AI stays off.
      return refuse(503, 'ai_off');
    }

    // Main service, one more try, then the fallback service if there is one.
    const [main, spare] = providers;
    const order: [Provider, boolean][] = [[main!, false], [main!, true], ...(spare ? [[spare, true] as [Provider, boolean]] : [])];
    let tries = 0;
    let last = 'failed';
    let skipMain = false;
    for (const [provider, plain] of order) {
      if (skipMain && provider === main) continue;
      tries++;
      try {
        const signal = AbortSignal.any([r.signal, AbortSignal.timeout(deps.tryMs ?? TRY_MS)]);
        const reply = await provider({ system: task.system, user, schema: task.output, signal, plain });
        if (!valid(task.output, reply)) throw new AiError('wrong_shape');
        const kept = task.check(reply as Out, input);
        if (kept === null) throw new AiError('unsupported_claim');
        log('ok', tries);
        return new Response(JSON.stringify(kept), { headers });
      } catch (e) {
        if (r.signal.aborted) return refuse(499, 'cancelled');
        last = e instanceof AiError ? e.code : (e as Error).name === 'TimeoutError' ? 'timeout' : 'network';
        // The free allowance is one pot for every model, so nothing more will work today.
        if (last === 'daily_limit') {
          log(last, tries);
          return fail(429, 'limit');
        }
        // A refused key will be refused again.
        if (last === 'http_401' || last === 'http_403') skipMain = true;
      }
    }
    log(last, tries);
    return fail(502, 'ai_failed');
  } catch {
    return refuse(500, 'server');
  }
}

export const endpoint = <In, Out>(name: string, task: Task<In, Out>) =>
  ({ fetch: (r: Request) => run(name, task, r, { env: process.env }) });
