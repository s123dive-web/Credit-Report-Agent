import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from '../../api/_lib/handler';
import type { Provider } from '../../api/_lib/providers';
import { readRepair, review, writeLetter } from '../../api/_lib/tasks';
import { AiOff, pool, repair, reviewAccount, wordLetter } from '../../src/ai/client';
import { runChecks } from '../../src/core/engine';
import { analyse, disputeAnswer, type Progress } from '../../src/core/flow';
import { buildLetter } from '../../src/core/letters';
import { Masker } from '../../src/core/mask';
import { DEMO_DAY, SAMPLE_IDS, sampleInput, sampleReport } from '../../src/data/samples';
import { fakeAi } from '../fake-ai';

const who = { visitor: crypto.randomUUID(), run: crypto.randomUUID() };
const never = new AbortController().signal;
let bodies: string[] = [];
/** The browser's calls go straight into the real backend code, with a stand-in AI behind it. */
const serve = (provider: Provider) => {
  bodies = [];
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    bodies.push(init.body as string);
    const r = new Request(`https://app.example${path}`, { ...init, headers: { ...init.headers, origin: 'https://app.example' } });
    const deps = { env: {}, providers: [provider], store: async (c: unknown[]) => c.map(() => 1) };
    return path === '/api/read-repair' ? run('a', readRepair, r, deps)
      : path === '/api/review' ? run('b', review, r, deps) : run('c', writeLetter, r, deps);
  });
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function disputed(id: number) {
  const p: Progress = { report: sampleReport(id), input: sampleInput(id), answers: { details: 'no', yours: 'no' }, months: {}, aiNotes: {} };
  for (const { key, flag } of analyse(p).flags) p.answers[key] ??= disputeAnswer(flag.error_type);
  const a = analyse(p);
  return a.flags.filter((f) => f.state === 'disputed').map((f) => ({
    report: p.report, flag: f.flag, input: p.input, months: null, enquiries: a.enquiries, today: DEMO_DAY,
  }));
}

describe('letters worded by the AI', () => {
  it.each([...SAMPLE_IDS])('sample %i: every letter passes the backend and holds nothing personal', async (id) => {
    serve(fakeAi);
    const { personal, contact, accounts } = sampleReport(id);
    const secrets = [personal.name, personal.date_of_birth, ...personal.identification.map((x) => x.number),
      ...contact.addresses.map((a) => a.address), ...contact.telephones.map((t) => t.number), ...contact.emails,
      ...accounts.map((a) => a.account_number), ...(personal.name ?? '').split(' ').filter((w) => w.length > 2)] as string[];
    for (const ctx of disputed(id).filter((c) => c.flag.account)) {
      const w = await wordLetter(ctx, who, never);
      expect(w?.what).toContain(ctx.report.accounts.find((a) => a.ref === ctx.flag.account)!.member_name);
      expect(buildLetter(ctx, 'lender', w!).body).toContain(w!.what);
      for (const s of secrets) expect(bodies.at(-1)!.toUpperCase()).not.toContain(s.toUpperCase());
    }
  });
  it('falls back to the template when the reply uses a stand-in it was never given', async () => {
    const made = { what: 'This closed account [ACCOUNT_77] still shows a balance in my report.', ask: 'Please correct this entry soon.' };
    serve(async () => made);
    await expect(wordLetter(disputed(1)[0]!, who, never)).rejects.toThrow('failed');
    // The browser checks again, in case the backend let it through.
    vi.stubGlobal('fetch', async () => Response.json({ ...made, what: made.what.replace('_77', '') }));
    expect(await wordLetter(disputed(1)[0]!, who, never)).toBeNull();
    vi.stubGlobal('fetch', async () => Response.json({ ...made, what: made.what.replace('ACCOUNT_77', 'EMAIL_X') }));
    expect(await wordLetter(disputed(1)[0]!, who, never)).toBeNull();
  });
});

describe('repairing a field (M3)', () => {
  const report = () => {
    const r = sampleReport(1);
    r.accounts[0]!.date_closed = null;
    r.accounts[0]!.unread = ['date_closed', 'payment_history'];
    return r;
  };
  const text = (r: ReturnType<typeof report>) => `MEMBER NAME | ACCOUNT NUMBER\n${r.accounts[0]!.member_name} | ${r.accounts[0]!.account_number}\nCURRENT BALANCE | 38,400\nCLOSURE DATE | 14/03/2026`;
  it('takes a value that is printed in the entry, and marks it', async () => {
    serve(fakeAi);
    const r = report();
    const out = await repair({ account: r.accounts[0]!, text: text(r) }, who, new Masker(r), never);
    expect(out.filled).toEqual(['date_closed']);
    expect(out.account.date_closed).toBe('14/03/2026');
    expect(out.account.unread).toEqual(['payment_history']);
    expect(bodies[0]).not.toContain(r.accounts[0]!.account_number);
  });
  it('drops a value that is not printed, or does not suit the field, even if the backend let it through', async () => {
    for (const value of ['15/03/2026', '38,400']) {
      vi.stubGlobal('fetch', async () => Response.json({ values: [{ field: 'date_closed', value }] }));
      const r = report();
      const out = await repair({ account: r.accounts[0]!, text: text(r) }, who, new Masker(r), never);
      expect(out.filled).toEqual([]);
      expect(out.account.unread).toContain('date_closed');
    }
  });
});

describe('the review can only ask (M3, M9)', () => {
  it('leaves every rule flag in place and adds nothing but a question', async () => {
    serve(async () => ({ items: [{ topic: 'other', reason: 'The ownership does not fit the account type here.', fields: ['ownership'] }] }));
    const r = sampleReport(1);
    const before = runChecks(r, {}).flags;
    const items = await reviewAccount(r.accounts[2]!, r, who, new Masker(r), never);
    expect(items).toHaveLength(1);
    const p: Progress = { report: r, input: {}, answers: {}, months: {}, aiNotes: { [r.accounts[2]!.ref]: items } };
    expect(runChecks(r, {}).flags).toEqual(before);
    expect(analyse(p).cards[r.accounts[2]!.ref]).toBe('ask');
    expect(analyse(p).flags.map((f) => f.flag)).toEqual(before);
  });
});

describe('a poor connection', () => {
  it('tries a lost request once more, then stops asking', async () => {
    vi.useFakeTimers();
    const lost = vi.fn(async () => { throw new TypeError('network'); });
    vi.stubGlobal('fetch', lost);
    const r = sampleReport(1);
    const result = expect(reviewAccount(r.accounts[0]!, r, who, new Masker(r), never)).rejects.toBeInstanceOf(AiOff);
    await vi.runAllTimersAsync();
    await result;
    expect(lost).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it('stops at once when cancelled', async () => {
    const stop = new AbortController();
    stop.abort();
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const r = sampleReport(1);
    await expect(reviewAccount(r.accounts[0]!, r, who, new Masker(r), stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(f).not.toHaveBeenCalled();
  });
  it('runs a few at a time and does each once', async () => {
    let now = 0;
    let most = 0;
    const done: number[] = [];
    await pool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 2));
      now--;
      done.push(n);
    });
    expect(most).toBe(3);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
