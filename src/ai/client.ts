// Calls our own backend. Every request passes the masker's last gate first.
import { cleanItems, wordingFits, wordingIsSafe, type LetterWording, type ReviewItem } from '../core/ai-checks';
import { runChecks } from '../core/engine';
import { letterEvidence, type LetterContext } from '../core/letters';
import { Masker } from '../core/mask';
import type { Account, AccountField, Report } from '../core/types';
import { readValue, type ParsedAccount } from '../pdf/parse';

const TIMEOUT_MS = 58_000;
const PAUSE_MS = 1_500;
/** The service is switched off, over its limit or unreachable: do not ask again for this report. */
export class AiOff extends Error {}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const stop = () => {
    clearTimeout(timer);
    reject(new DOMException('Cancelled', 'AbortError'));
  };
  const timer = setTimeout(() => {
    signal.removeEventListener('abort', stop);
    resolve();
  }, ms);
  signal.addEventListener('abort', stop, { once: true });
});

export interface Who {
  visitor: string;
  run: string;
}
async function call(path: string, who: Who, data: object, masker: Masker, signal: AbortSignal): Promise<unknown> {
  const body = JSON.stringify({ ...who, ...data });
  masker.assertClean(JSON.stringify(data));
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    let response: Response | null;
    try {
      response = await fetch(path, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body, credentials: 'omit',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      if (response.ok) return await response.json();
    } catch {
      signal.throwIfAborted();
      response = null;
    }
    // The backend has already retried an AI failure, so only a lost connection is worth another try here.
    if (response) {
      if ([404, 405, 429, 503].includes(response.status)) throw new AiOff();
      throw new Error('failed');
    }
    if (attempt > 0) throw new AiOff();
    await wait(PAUSE_MS, signal);
  }
}

const FORBIDDEN_KEYS = new Set(['ref', 'unread', 'payment_history']);

type Field = Exclude<AccountField, 'payment_history'>;
/** Fills unread fields. Each value must be printed in the entry's own text and make sense for its field. */
export async function repair(p: ParsedAccount, who: Who, masker: Masker, signal: AbortSignal): Promise<{ account: Account; filled: Field[] }> {
  const missing = (p.account.unread ?? []).filter((f): f is Field => f !== 'payment_history');
  const none = { account: p.account, filled: [] };
  const text = masker.mask(p.text);
  if (!missing.length || text.length > 6000) return none;
  const reply = await call('/api/read-repair', who, { text, missing }, masker, signal) as { values?: { field: Field; value: string }[] };
  const account: Account = { ...p.account };
  const filled: Field[] = [];
  const cells = new Set(p.text.split(/\n| \| /).map((c) => c.trim()));
  for (const { field, value } of Array.isArray(reply.values) ? reply.values : []) {
    if (!missing.includes(field) || filled.includes(field) || typeof value !== 'string') continue;
    const raw = masker.unmask(value).trim();
    const v = readValue(field, raw);
    if (v === undefined || !cells.has(raw)) continue;
    Object.assign(account, { [field]: v });
    filled.push(field);
  }
  const unread = (p.account.unread ?? []).filter((f) => f === 'payment_history' || !filled.includes(f));
  if (unread.length) account.unread = unread;
  else delete account.unread;
  return { account, filled };
}

/** Odd things the rules do not cover. These are only ever "please check this". */
export async function reviewAccount(account: Account, report: Report, who: Who, masker: Masker, signal: AbortSignal): Promise<ReviewItem[]> {
  const known = Object.fromEntries(Object.entries(account).filter(([k]) => !FORBIDDEN_KEYS.has(k)));
  const data = masker.maskDeep({
    account: known, payment_history: account.payment_history,
    found: runChecks(report, {}).flags.filter((f) => f.account === account.ref).map((f) => f.error_type),
  });
  const reply = await call('/api/review', who, data, masker, signal) as { items?: ReviewItem[] };
  if (!Array.isArray(reply.items)) return [];
  const unread = new Set<string>(account.unread ?? []);
  return cleanItems(reply.items, { ...data.account, payment_history: data.payment_history }, JSON.stringify([data.account, data.payment_history]))
    .filter((i) => !i.fields.some((f) => unread.has(f)))
    .map((i) => ({ ...i, reason: masker.unmask(i.reason) }));
}

/** The two worded paragraphs of one letter. Null when the reply cannot be trusted. */
export async function wordLetter(c: LetterContext, who: Who, signal: AbortSignal): Promise<LetterWording | null> {
  const masker = new Masker(c.report, c.input.corrections);
  const own = c.report.accounts.find((a) => a.ref === c.flag.account);
  const evidence = letterEvidence(c);
  const facts = masker.maskDeep([
    ...(own ? (['member_name', 'account_type', 'date_opened'] as const).map((field) => ({ field, value: own[field] })) : []),
    ...evidence.map((e) => ({
      field: e.field.startsWith('payment_history.') ? 'payment_mark' : `${e.account === c.flag.account ? '' : 'other.'}${e.field}`,
      value: e.value,
    })),
  ].map((f) => ({ field: f.field, value: f.value === null ? 'blank' : String(f.value) })));
  const months = evidence.filter((e) => e.field.startsWith('payment_history.')).map((e) => e.field.slice(16));
  const reply = await call('/api/write-letter', who, { error: c.flag.error_type, facts, months }, masker, signal) as LetterWording | null;
  if (!reply || typeof reply.what !== 'string' || typeof reply.ask !== 'string') return null;
  if (!wordingIsSafe(reply, JSON.stringify([facts, months])) || !wordingFits(c.flag.error_type, reply)) return null;
  const real = { what: masker.unmask(reply.what), ask: masker.unmask(reply.ask) };
  // A stand-in we never issued would show up in the letter, so such a reply is not used.
  return /\[[A-Z_\d]+\]/.test(real.what + real.ask) ? null : real;
}

/** Runs a few jobs at a time. One failing job never stops the others. */
export async function pool<T>(items: T[], size: number, job: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await job(items[i]!, i);
    }
  }));
}
