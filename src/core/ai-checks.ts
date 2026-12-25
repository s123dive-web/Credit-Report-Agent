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

export function cleanItems(items: ReviewItem[], account: Record<string, unknown>, source: string): ReviewItem[] {
  return items.filter((i) => {
    const fields = i.fields.filter((f) => f in account);
    return fields.length > 0 && fields.length === i.fields.length && i.reason.trim().length >= 8
      && !NEVER.test(i.reason) && onlyKnownFacts(i.reason, source);
  }).slice(0, 3);
}

export function wordingIsSafe(w: LetterWording, source: string): boolean {
  const text = `${w.what}\n${w.ask}`;
  return w.what.trim().length >= 20 && w.ask.trim().length >= 20 && /^please\b/i.test(w.ask.trim())
    && !NEVER.test(text) && onlyKnownFacts(text, source);
}

/** These letters are always built from the template: their facts are personal details, which never go to the AI. */
export const LETTER_NEVER_BY_AI: ErrorType = 'wrong_personal_details';
