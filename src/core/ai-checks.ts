// The rules recheck the AI (M3, M5). Used by the backend and again in the browser.
// The backend runs these files unbundled, so this file has no imports except types.
import type { AccountField, ErrorType } from './types.js';

export const TOPICS = ['dates', 'amounts', 'status', 'payments', 'other'] as const;
export interface ReviewItem {
  topic: (typeof TOPICS)[number];
  reason: string;
  fields: AccountField[];
}
export interface LetterWording {
  what: string;
  ask: string;
}

const flat = (s: string) => s.toUpperCase().replace(/[\s,]+/g, '');
/** A value the AI gives must be printed in the text it was given. */
export function appearsIn(value: string, source: string): boolean {
  const v = flat(value);
  return v !== '' && source.split(/\n| \| /).some((part) => flat(part) === v);
}

const MONTHS = 'january february march april may june july august september october november december'.split(' ');
/** Every number, date and month in a sentence, in one comparable form. */
function facts(text: string): string[] {
  const s = text.toLowerCase().replace(/(\d),(?=\d)/g, '$1');
  const numbers = s.match(/\d+(?:\.\d+)?/g)?.map((n) => String(Number(n))) ?? [];
  return [...numbers, ...MONTHS.filter((m) => new RegExp(`\\b${m}\\b`).test(m === 'may' ? text.replace(/\bmay\b/g, '').toLowerCase() : s))];
}
/** True when the text holds no number or month that the source does not. */
export function onlyKnownFacts(text: string, source: string): boolean {
  const known = new Set(facts(source));
  for (const [, m] of source.matchAll(/\b\d{4}-(\d{2})\b/g)) known.add(MONTHS[Number(m) - 1] ?? '');
  for (const [, m] of source.matchAll(/\b\d{1,2}\/(\d{1,2})\/\d{4}\b/g)) known.add(MONTHS[Number(m) - 1] ?? '');
  // A date must match as a whole, not as three numbers that happen to be there.
  const pad = (n: string) => n.padStart(2, '0');
  const slashed = [...text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g)].map(([, d, m, y]) => `${pad(d!)}/${pad(m!)}/${y}`);
  const spelled = [...text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+),?\s+(\d{4})\b/gi)]
    .flatMap(([, d, m, y]) => (MONTHS.includes(m!.toLowerCase()) ? [`${pad(d!)}/${pad(String(MONTHS.indexOf(m!.toLowerCase()) + 1))}/${y}`] : []));
  const dates = source.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_, d: string, m: string, y: string) => `${pad(d)}/${pad(m)}/${y}`);
  return facts(text).every((f) => known.has(f)) && [...slashed, ...spelled].every((d) => dates.includes(d));
}

// Accusations, legal claims and proof the borrower never mentioned. Legal lines come from code only.
const NEVER = /fraud|crim|theft|stolen|steal|scam|forg(e|ed|ery)\b|illegal|unlawful|negligen|malicious|lawyer|lawsuit|\bsue\b|court|police|\brbi\b|reserve bank|ombudsman|circular|compensat|penalt|damages|legal|regulat|guarantee|score|proof|evidence|receipt|certificate|enclos|attach|statement|instruction|https?:|www\.|[<>{}]/i;

/**
 * Fields the review does not look at. A healthy entry often seems odd on these: the start and end dates only say which
 * months the payment marks cover, a payment can come after the reporting date, instalments cannot be worked out from one entry,
 * on a card the sanctioned amount is the most ever used, which need not match the limit,
 * a home is usually worth more than the loan taken against it,
 * and the member name is the lender, which says nothing about whose account it is.
 */
export const NOT_REVIEWED: ReadonlySet<string> = new Set<AccountField>(['payment_start_date', 'payment_end_date',
  'date_reported_and_certified', 'repayment_tenure', 'emi_amount', 'actual_payment_amount', 'payment_frequency', 'rate_of_interest', 'credit_limit', 'cash_limit', 'member_name',
  'value_of_collateral', 'type_of_collateral']);

/** The order these dates must come in. */
const IN_ORDER = ['date_opened', 'date_of_last_payment', 'date_closed'] as const;
const sortable = (v: unknown) => /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(typeof v === 'string' ? v : '')?.slice(1).reverse().join('') ?? null;
/** A remark about dates is kept only when two of the dates it names really are out of order. */
function datesClash(fields: string[], account: Record<string, unknown>): boolean {
  const days = IN_ORDER.filter((f) => fields.includes(f)).map((f) => sortable(account[f])).filter((d) => d !== null);
  return days.some((d, i) => i > 0 && d < days[i - 1]!);
}

export function cleanItems(items: ReviewItem[], account: Record<string, unknown>, source: string): ReviewItem[] {
  return items.filter((i) => {
    const fields = i.fields.filter((f) => f in account && !NOT_REVIEWED.has(f));
    return fields.length > 0 && fields.length === i.fields.length && i.reason.trim().length >= 8
      // A dash in the report is not odd.
      && fields.every((f) => account[f] !== null)
      // Payment marks have no field a remark could point to, and a field's own name is not plain language.
      && !/histor|[a-z]_[a-z]/i.test(i.reason)
      && (!(i.topic === 'dates' || fields.every((f) => f.startsWith('date_'))) || datesClash(fields, account))
      && !NEVER.test(i.reason) && onlyKnownFacts(i.reason, source);
  }).slice(0, 3);
}

export function wordingIsSafe(w: LetterWording, source: string): boolean {
  const text = `${w.what}\n${w.ask}`;
  return w.what.trim().length >= 20 && w.ask.trim().length >= 20 && /^please\b/i.test(w.ask.trim())
    && !NEVER.test(text) && onlyKnownFacts(text, source);
}

const PAID = /\brepaid\b|\bpaid\b[^.]*\b(full|off)\b/i;
const CLOSED = /\bclos/i;
const LATE = /\blate\b|overdue|past due/i;
/** What the first paragraph must say for each mistake. */
const MUST_SAY: Partial<Record<ErrorType, RegExp[]>> = {
  balance_after_closure: [CLOSED, /balance|amount|outstanding|owe|payable/i],
  late_mark_after_closure: [CLOSED, LATE],
  closing_date_before_opening_date: [CLOSED, /\bopen/i],
  duplicate_entry: [/twice|duplicate|\btwo\b|second|same/i],
  closed_still_open: [CLOSED],
  late_update_after_repayment: [PAID],
  wrong_overdue_mark: [/on time|\bnot\b[^.]*\blate\b|never[^.]*\blate\b/i, LATE],
  wrong_status: [PAID],
  not_your_loan: [/\bnot\b|never/i],
};
/** True when the letter argues the mistake the borrower confirmed, and not something else or the opposite. */
export function wordingFits(error: ErrorType, w: LetterWording): boolean {
  if (!(MUST_SAY[error] ?? []).every((re) => re.test(w.what))) return false;
  // A field's own name is not plain language, and the request must say what to change.
  if (/[a-z]_[a-z]/.test(`${w.what} ${w.ask}`) || /^please (correct|fix) (this|the) (mistake|error)\.?$/i.test(w.ask.trim())) return false;
  // "Settled" is a bad mark on a credit report. Only a letter about that status may use the word.
  if (error !== 'wrong_status') return !/settle|written[- ]off|write[- ]off/i.test(`${w.what} ${w.ask}`);
  // It may ask for "Settled" to be removed, never for the loan to be shown as settled.
  const ask = w.ask.replace(/\b(remov\w*|delet\w*|instead of|rather than)\b[^.]*?\b(settled|written[- ]off)\b/gi, '');
  return !/settled|written[- ]off/i.test(ask);
}

/** These letters are always built from the template: their facts are personal details, which never go to the AI. */
export const LETTER_NEVER_BY_AI: ErrorType = 'wrong_personal_details';
