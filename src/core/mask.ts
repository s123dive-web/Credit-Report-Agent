// M1: stand-in tokens replace personal values before any text leaves the browser.
// The token map lives in memory only. The same value always gets the same token.
import { parseDate, formatDate } from './dates';
import type { Report } from './types';

type Kind = 'NAME' | 'NAME_PART' | 'DOB' | 'PAN' | 'ID' | 'ADDRESS' | 'PHONE' | 'EMAIL' | 'AADHAAR' | 'ACCOUNT';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const key = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{M}\p{N}*]+/gu, '');
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{M}\\p{N}])';

/** Words may be separated by any spacing or punctuation (a value can wrap across lines). */
const wordy = (v: string) => v.trim().split(/[\s,.;:-]+/).filter(Boolean).map(esc).join('[\\s,.;:-]+');
/** Numbers may be printed in groups: "9000 000 001". */
const grouped = (v: string) => [...v.replace(/[\s-]+/g, '')].map(esc).join('[\\s-]?');

function datePattern(v: string): string {
  const day = parseDate(v);
  if (day === null) return wordy(v);
  const [d, m, y] = formatDate(day).split('/') as [string, string, string];
  const name = new Date(day * 86_400_000).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  const loose = (n: string) => n.replace(/^0/, '0?');
  return [
    `${loose(d)}[\\s/.-]${loose(m)}[\\s/.-]${y}`,
    `${y}[/.-]${m}[/.-]${d}`,
    `${loose(d)}[\\s-]${name}[a-z]*[\\s,.-]+${y}`,
  ].join('|');
}

// Values nobody told us about are caught by shape.
const YEARS = '(?!(?:(?:19|20)\\d{2}[ -]?){3})';
const DATE_LIKE = '(?!(?:\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|\\d{4}[/-]\\d{2}[/-]\\d{2})(?![A-Z0-9*/-]))';
const SHAPES: [Kind, string][] = [
  ['EMAIL', '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+'],
  ['PAN', `${START}[A-Z]{5}\\d{4}[A-Z]${END}`],
  ['PHONE', `(?<![\\p{L}\\p{N}])(?:\\+?91[ -]?|0)?[6-9]\\d{4}[ -]?\\d{5}${END}`],
  ['AADHAAR', `${START}${YEARS}\\d{4}[ -]?\\d{4}[ -]?\\d{4}${END}`],
  // Any run of 8 or more letters, digits, * / - holding at least four digits, that is not a date.
  ['ACCOUNT', `(?<![A-Z0-9*/-])${DATE_LIKE}(?=(?:[A-Z*/-]*\\d){4})[A-Z0-9*/-]{8,}`],
];
const TOKEN = /\[(?:NAME|(?:NAME|NAME_PART|DOB|PAN|ID|ADDRESS|PHONE|EMAIL|AADHAAR|ACCOUNT)_\d+)\]/gi;

export class LeakError extends Error {
  constructor() {
    super('A personal value was about to be sent. The request was stopped.');
  }
}

export class Masker {
  private tokens = new Map<string, string>();
  private originals = new Map<string, string>();
  private counts = new Map<Kind, number>();
  private known: { kind: Kind; value: string; pattern: string }[] = [];
  private all: RegExp;
  private knownOnly: RegExp | null;

  /** `extra` holds values typed by the borrower, such as a corrected name. */
  constructor(report: Report, extra: { name?: string; date_of_birth?: string; address?: string } = {}) {
    const add = (kind: Kind, value: string | null | undefined, pattern: (v: string) => string) => {
      if (value && key(value).length >= 2) this.known.push({ kind, value: value.trim(), pattern: pattern(value) });
    };
    const { personal, contact, accounts } = report;
    for (const name of [personal.name, extra.name]) {
      add('NAME', name, wordy);
      const words = (name ?? '').split(/[\s.]+/).filter((w) => w.length >= 3);
      if (words.length > 1) for (const word of words) add('NAME_PART', word, wordy);
    }
    for (const dob of [personal.date_of_birth, extra.date_of_birth]) add('DOB', dob, datePattern);
    for (const id of personal.identification) add(/PAN|income tax/i.test(id.type) ? 'PAN' : 'ID', id.number, grouped);
    for (const a of [...contact.addresses.map((x) => x.address), extra.address]) add('ADDRESS', a, wordy);
    for (const t of contact.telephones) add('PHONE', t.number, grouped);
    for (const e of contact.emails) add('EMAIL', e, esc);
    for (const a of accounts) add('ACCOUNT', a.account_number, grouped);

    // Longest first, so "…4471-01" is not half-matched as "…4471".
    this.known.sort((a, b) => b.value.length - a.value.length);
    for (const k of this.known) this.tokenFor(k.kind, k.value);

    const wrap = (p: string) => `${START}(?:${p})${END}`;
    const knownParts = this.known.map((k, i) => `(?<k${i}>${wrap(k.pattern)})`);
    const shapeParts = SHAPES.map(([kind, p]) => `(?<${kind}>${p})`);
    // Text in the report that already looks like one of our tokens is defused first.
    this.all = new RegExp([`(?<fake>${TOKEN.source})`, ...knownParts, ...shapeParts].join('|'), 'giu');
    this.knownOnly = this.known.length ? new RegExp(this.known.map((k) => wrap(k.pattern)).join('|'), 'iu') : null;
  }

  private tokenFor(kind: Kind, value: string): string {
    const id = key(value);
    const existing = this.tokens.get(id);
    if (existing) return existing;
    const n = (this.counts.get(kind) ?? 0) + 1;
    this.counts.set(kind, n);
    const token = kind === 'NAME' && n === 1 ? '[NAME]' : `[${kind}_${n}]`;
    this.tokens.set(id, token);
    this.originals.set(token, value);
    return token;
  }

  mask(text: string): string {
    return text.replace(this.all, (...args) => {
      const match = args[0] as string;
      const groups = args[args.length - 1] as Record<string, string | undefined>;
      if (groups.fake) return `(${match.slice(1, -1)})`;
      const name = Object.keys(groups).find((g) => groups[g] !== undefined)!;
      const index = /^k(\d+)$/.exec(name);
      if (index) {
        const k = this.known[Number(index[1])]!;
        return this.tokenFor(k.kind, k.value);
      }
      return this.tokenFor(name as Kind, match);
    });
  }

  /** Masks every string inside a JSON-like value. Object keys are our own field names. */
  maskDeep<T>(value: T): T {
    if (typeof value === 'string') return this.mask(value) as T;
    if (Array.isArray(value)) return value.map((v) => this.maskDeep(v)) as T;
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.maskDeep(v)])) as T;
    }
    return value;
  }

  /** Puts the real values back. One pass, so a restored value is never expanded again. */
  unmask(text: string): string {
    return text.replace(TOKEN, (t) => this.originals.get(t.toUpperCase()) ?? t);
  }

  /** Last gate before a request: throws if any known personal value is still in the text. */
  assertClean(outgoing: string): void {
    if (this.knownOnly?.test(outgoing)) throw new LeakError();
  }
}
