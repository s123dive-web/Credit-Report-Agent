// Daily counters. With Upstash Redis they survive restarts; without it they last as long as one server instance.
import { createHmac } from 'node:crypto';

export const LIMITS = { runsPerVisitor: 5, callsPerRun: 150, callsPerAddress: 1500, callsPerDay: 3000 };
type Env = Record<string, string | undefined>;
type Command = (string | number)[];
export type Store = (commands: Command[]) => Promise<number[]>;

const memory = new Map<string, number | Set<string>>();
/** The few Redis commands used below, for running without Redis. */
export const memoryStore: Store = async (commands) => {
  if (memory.size > 50_000) memory.clear();
  return commands.map(([name, key, value]) => {
    const k = String(key);
    if (name === 'INCR') {
      const n = Number(memory.get(k) ?? 0) + 1;
      memory.set(k, n);
      return n;
    }
    const set = (memory.get(k) as Set<string> | undefined) ?? new Set<string>();
    if (name === 'SADD') memory.set(k, set.add(String(value)));
    return name === 'SCARD' ? set.size : 1;
  });
};

export const redisStore = (url: string, token: string): Store => async (commands) => {
  const r = await fetch(`${url.replace(/\/+$/, '')}/pipeline`, {
    method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(commands), signal: AbortSignal.timeout(3000),
  });
  if (!r.ok) throw new Error('store');
  return (await r.json() as { result?: number; error?: string }[]).map((x) => {
    if (x.error || typeof x.result !== 'number') throw new Error('store');
    return x.result;
  });
};
export function storeFrom(env: Env): Store {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  return url && token ? redisStore(url, token) : memoryStore;
}

/** Counts this call. False when any limit is passed. Addresses are hashed with a secret and kept for two days. */
export async function allowed(store: Store, env: Env, who: { visitor: string; run: string; address: string }): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const address = createHmac('sha256', env.AI_API_KEY ?? 'x').update(who.address).digest('hex').slice(0, 24);
  const key = (...p: string[]) => ['crda', day, ...p].join(':');
  const [visitor, run, from, all] = [key('v', who.visitor), key('r', who.visitor, who.run), key('a', address), key('all')];
  const keep = (k: string): Command => ['EXPIRE', k, 172_800];
  const r = await store([
    ['SADD', visitor, who.run], ['SCARD', visitor], ['INCR', run], ['INCR', from], ['INCR', all],
    keep(visitor), keep(run), keep(from), keep(all),
  ]);
  const perDay = Number(env.AI_DAILY_LIMIT) > 0 ? Number(env.AI_DAILY_LIMIT) : LIMITS.callsPerDay;
  return r[1]! <= LIMITS.runsPerVisitor && r[2]! <= LIMITS.callsPerRun && r[3]! <= LIMITS.callsPerAddress && r[4]! <= perDay;
}
