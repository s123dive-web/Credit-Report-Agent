// The three fixed tasks on Cloudflare. The built site itself is served by Cloudflare from dist-cloudflare/.
import { run } from '../api/_lib/handler.js';
import { readRepair, review, writeLetter, type Task } from '../api/_lib/tasks.js';
import { SECURITY_HEADERS } from '../server/headers.js';
import type { Counters } from './counters.js';
import { MAIN_MODEL, SPARE_MODEL, workersAi, type AiBinding } from './workers-ai.js';

export { Counters } from './counters.js';

export interface Env {
  AI: AiBinding;
  COUNTERS: DurableObjectNamespace<Counters>;
  /** Optional settings, typed in the Cloudflare dashboard. */
  AI_ENABLED?: string;
  AI_MODEL?: string;
  AI_DAILY_LIMIT?: string;
}

const TASKS = new Map<string, [string, Task<never, never>]>([
  ['/api/read-repair', ['readRepair', readRepair as unknown as Task<never, never>]],
  ['/api/review', ['review', review as unknown as Task<never, never>]],
  ['/api/write-letter', ['writeLetter', writeLetter as unknown as Task<never, never>]],
]);

async function answer(request: Request, env: Env): Promise<Response> {
  const task = TASKS.get(new URL(request.url).pathname);
  if (!task) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  const headers = new Headers(request.headers);
  // Cloudflare sets this one itself, whatever the visitor sends.
  headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? 'unknown');
  const settings = { AI_ENABLED: env.AI_ENABLED, AI_DAILY_LIMIT: env.AI_DAILY_LIMIT };
  return run(task[0], task[1], new Request(request, { headers }), {
    env: settings,
    providers: [workersAi(env.AI, env.AI_MODEL?.trim() || MAIN_MODEL), workersAi(env.AI, SPARE_MODEL)],
    store: (commands) => env.COUNTERS.get(env.COUNTERS.idFromName('all')).pipeline(commands),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reply = await answer(request, env);
    const headers = new Headers(reply.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
    return new Response(reply.body, { status: reply.status, headers });
  },
};
