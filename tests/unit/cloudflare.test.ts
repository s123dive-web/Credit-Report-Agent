import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { run } from '../../api/_lib/handler';
import { writeLetter } from '../../api/_lib/tasks';
import { MAIN_MODEL, SPARE_MODEL, workersAi, type AiBinding } from '../../cloudflare/workers-ai';

const good = { what: 'I closed this loan with KONKAN FINANCE LTD, but it is still shown as open.', ask: 'Please report the closing date.' };
const ask = (signal = new AbortController().signal, plain = false) =>
  ({ system: 'S', user: 'U', schema: writeLetter.output, signal, plain });
const chat = (content: string, finish_reason = 'stop') => ({ choices: [{ finish_reason, message: { content } }] });
const binding = (answer: (model: string, input: Record<string, unknown>) => unknown) => {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const ai: AiBinding = { run: async (model, input) => { calls.push({ model, input }); return answer(model, input); } };
  return { ai, calls };
};
const send = (ai: AiBinding, tryMs?: number) => run('writeLetter', writeLetter, new Request('https://app.example/api/write-letter', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify({ visitor: crypto.randomUUID(), run: crypto.randomUUID(), error: 'closed_still_open', months: [],
    facts: [{ field: 'member_name', value: 'KONKAN FINANCE LTD' }] }),
}), { env: {}, store: async (c) => c.map(() => 1), providers: [workersAi(ai, MAIN_MODEL), workersAi(ai, SPARE_MODEL)], ...(tryMs ? { tryMs } : {}) });

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(' ')));
});
afterEach(() => void vi.restoreAllMocks());

describe("Cloudflare's free AI", () => {
  it('asks each model in its own format, with the prompt and the data apart', async () => {
    const { ai, calls } = binding((m) => (m === MAIN_MODEL ? chat(JSON.stringify(good)) : { response: good }));
    expect(await workersAi(ai, MAIN_MODEL)(ask())).toEqual(good);
    expect(await workersAi(ai, MAIN_MODEL)(ask(undefined, true))).toEqual(good);
    expect(await workersAi(ai, SPARE_MODEL)(ask())).toEqual(good);
    const messages = calls[0]!.input.messages as { role: string; content: string }[];
    expect(messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(messages[1]!.content).toBe('U');
    expect(calls[0]!.input).toMatchObject({ response_format: { json_schema: { name: 'reply', strict: true } } });
    expect(calls[1]!.input).not.toHaveProperty('response_format');
    expect(calls[2]!.input).toMatchObject({ response_format: { json_schema: { type: 'object' } } });
  });
  it('reads JSON inside a code fence or a string, and refuses anything else', async () => {
    const reply = (r: unknown, model = MAIN_MODEL) => workersAi(binding(() => r).ai, model)(ask());
    expect(await reply(chat('```json\n{"a":1}\n```'))).toEqual({ a: 1 });
    expect(await reply({ response: '{"a":1}' }, SPARE_MODEL)).toEqual({ a: 1 });
    for (const bad of [chat('no'), chat(''), chat('{"a":'), {}, null]) await expect(reply(bad)).rejects.toThrow('not_json');
    await expect(reply(chat('{"a":1}', 'length'))).rejects.toThrow('stopped_early');
  });
  it('falls back to the other model when the first keeps failing', async () => {
    const { ai, calls } = binding((m) => {
      if (m === MAIN_MODEL) throw new Error('5028: model was deprecated');
      return { response: good };
    });
    const r = await send(ai);
    expect([r.status, await r.json()]).toEqual([200, good]);
    expect(calls.map((c) => c.model)).toEqual([MAIN_MODEL, MAIN_MODEL, SPARE_MODEL]);
  });
  it("stops at once when the day's free allowance is used up", async () => {
    const { ai, calls } = binding(() => { throw new Error('3036: You have used up your daily free allocation of 10,000 neurons.'); });
    const r = await send(ai);
    expect([r.status, await r.json()]).toEqual([429, { error: { code: 'limit' } }]);
    expect(calls).toHaveLength(1);
  });
  it('gives up on time even if the service never answers', async () => {
    const r = await send({ run: () => new Promise(() => {}) }, 20);
    expect(r.status).toBe(502);
    expect(JSON.parse(logged[0]!)).toMatchObject({ code: 'timeout', tries: 3 });
  });
  it('logs a code, never the text of an error', async () => {
    const { ai } = binding(() => { throw new Error('5004: Invalid data KONKAN'); });
    await send(ai);
    expect(JSON.parse(logged[0]!)).toMatchObject({ code: 'cf_5004' });
    expect(logged.join()).not.toMatch(/KONKAN|Invalid/);
  });
});

it('the settings the browser tests run with are the ones that go live', () => {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8').replace(/^\s*\/\/.*$/gm, '')) as Record<string, unknown>;
  const live = read('wrangler.jsonc');
  const tested = read('tests/cloudflare/wrangler.jsonc');
  for (const k of ['compatibility_date', 'compatibility_flags', 'durable_objects', 'migrations']) expect(tested[k], k).toEqual(live[k]);
  expect((tested.assets as { run_worker_first: string[] }).run_worker_first).toEqual((live.assets as { run_worker_first: string[] }).run_worker_first);
});
