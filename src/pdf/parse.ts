// The label parser: finds each field by its label. Anything it cannot find is listed as unread, never guessed.
import { parseDate } from '../core/dates';
import type { Account, AccountField, Address, Employment, Enquiry, Identification, Report } from '../core/types';
import { stackPages, toRows, type PageText, type Piece, type Row } from './layout';

const norm = (s: string) => s.toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ').trim();

type Section = 'personal' | 'contact' | 'employment' | 'accounts' | 'enquiries' | 'end';
const SECTIONS: [RegExp, Section][] = [
  [/^PERSONAL (INFORMATION|DETAILS)$/, 'personal'],
  [/^CONTACT (INFORMATION|DETAILS)$/, 'contact'],
  [/^EMPLOYMENT (INFORMATION|DETAILS)$/, 'employment'],
  [/^ACCOUNTS? (INFORMATION|SUMMARY)$/, 'accounts'],
  [/^ENQUIR(Y|IES) (INFORMATION|DETAILS)$/, 'enquiries'],
  [/^END OF (THE )?(CREDIT INFORMATION )?REPORT$/, 'end'],
];
const sectionOf = (row: Row): Section | undefined =>
  row.length === 1 ? SECTIONS.find(([re]) => re.test(norm(row[0]!.text)))?.[1] : undefined;

/** Labels as printed, without spacing or punctuation, and small wording differences. */
const LABELS: Record<string, AccountField> = {
  'CREDIT LIMIT': 'credit_limit', 'SANCTIONED AMOUNT': 'sanctioned_amount', 'HIGH CREDIT': 'sanctioned_amount',
  'HIGH CREDIT AMOUNT': 'sanctioned_amount', 'HIGH CREDIT SANCTIONED AMOUNT': 'sanctioned_amount',
  'CURRENT BALANCE': 'current_balance', 'CASH LIMIT': 'cash_limit', 'AMOUNT OVERDUE': 'amount_overdue',
  'RATE OF INTEREST': 'rate_of_interest', 'INTEREST RATE': 'rate_of_interest', 'REPAYMENT TENURE': 'repayment_tenure',
  'EMI AMOUNT': 'emi_amount', EMI: 'emi_amount', 'PAYMENT FREQUENCY': 'payment_frequency',
  'ACTUAL PAYMENT AMOUNT': 'actual_payment_amount', 'ACTUAL PAYMENT': 'actual_payment_amount',
  'DATE OPENED DISBURSED': 'date_opened', 'DATE OPENED': 'date_opened', 'DATE OPENED OR DISBURSED': 'date_opened',
  'DATE OF LAST PAYMENT': 'date_of_last_payment', 'LAST PAYMENT DATE': 'date_of_last_payment',
  'DATE CLOSED': 'date_closed', 'CLOSED DATE': 'date_closed',
  'DATE REPORTED AND CERTIFIED': 'date_reported_and_certified',
  'VALUE OF COLLATERAL': 'value_of_collateral', 'TYPE OF COLLATERAL': 'type_of_collateral',
  'SUIT FILED WILFUL DEFAULT': 'suit_filed_wilful_default', 'SUIT FILED WILLFUL DEFAULT': 'suit_filed_wilful_default',
  'CREDIT FACILITY STATUS': 'credit_facility_status', 'WRITTEN OFF AMOUNT TOTAL': 'written_off_amount_total',
  'WRITTEN OFF AMOUNT PRINCIPAL': 'written_off_amount_principal', 'SETTLEMENT AMOUNT': 'settlement_amount',
  'PAYMENT START DATE': 'payment_start_date', 'PAYMENT END DATE': 'payment_end_date',
};
const NUMBERS = new Set<AccountField>(['credit_limit', 'sanctioned_amount', 'current_balance', 'cash_limit',
  'amount_overdue', 'repayment_tenure', 'emi_amount', 'actual_payment_amount', 'value_of_collateral',
  'written_off_amount_total', 'written_off_amount_principal', 'settlement_amount']);
const DATES = new Set<AccountField>(['date_opened', 'date_of_last_payment', 'date_closed', 'date_reported_and_certified',
  'payment_start_date', 'payment_end_date']);
const HEAD: Record<string, AccountField> = {
  'MEMBER NAME': 'member_name', 'ACCOUNT TYPE': 'account_type', 'ACCOUNT NUMBER': 'account_number', OWNERSHIP: 'ownership',
};
export const ACCOUNT_FIELDS: AccountField[] = [...new Set([...Object.values(HEAD), ...Object.values(LABELS)]), 'payment_history'];

const DASH = /^[-–—]+$/;
/** The value of one field: null for a dash, undefined when it is there but makes no sense. */
export function readValue(field: AccountField, text: string): string | number | null | undefined {
  const s = text.trim();
  if (!s) return undefined;
  if (DASH.test(s)) return null;
  if (NUMBERS.has(field)) {
    const n = s.replace(/^(?:rs\.?|inr|₹)\s*/i, '').replace(/,/g, '');
    return /^\d+(\.\d+)?$/.test(n) ? Number(n) : undefined;
  }
  if (DATES.has(field)) return parseDate(s) === null ? undefined : s;
  return s;
}

const right = (p: Piece) => p.x + p.width;
/** The rest of a wrapped cell sits closer than the next row of the table would. */
const wraps = (above: Piece, below: Piece) => below.y - above.y <= above.size * 1.45;

/** Reads a table under a header row. Each body cell goes to the last column that starts at or before it. */
function table(rows: Row[], headers: string[]): Record<string, string>[] {
  const at = rows.findIndex((r) => norm(r[0]!.text).startsWith(headers[0]!) && r.length >= Math.min(2, headers.length));
  if (at < 0) return [];
  const columns = rows[at]!.map((p) => ({ x: p.x, name: norm(p.text) }));
  const body: Record<string, string>[] = [];
  let last: Row | null = null;
  for (const row of rows.slice(at + 1)) {
    const cells: Record<string, string> = {};
    if (!last && rows[at] && wraps(rows[at]![0]!, row[0]!) && row.every((p) => p.size <= rows[at]![0]!.size)) {
      // A second line of the header itself, such as INCOME / INDICATOR.
      for (const p of row) {
        const c = columns.findLast((x) => x.x <= p.x + 3);
        if (c) c.name += ` ${norm(p.text)}`;
      }
      continue;
    }
    for (const p of row) {
      const c = columns.findLast((x) => x.x <= p.x + 3);
      if (c) cells[c.name] = cells[c.name] ? `${cells[c.name]} ${p.text}` : p.text;
    }
    const previous = body.at(-1);
    if (previous && last && row.length < columns.length && wraps(last[0]!, row[0]!)) {
      for (const [k, v] of Object.entries(cells)) previous[k] = previous[k] ? `${previous[k]} ${v}` : v;
    } else body.push(cells);
    last = row;
  }
  return body;
}
const cell = (c: Record<string, string>, name: string): string | null => {
  const v = c[name]?.trim();
  return !v || DASH.test(v) ? null : v;
};
/** Cuts a section into tables, each starting at a row that begins with one of these headers. */
function split(rows: Row[], starts: string[]): Row[][] {
  const out: Row[][] = [];
  for (const row of rows) {
    if (starts.includes(norm(row[0]!.text))) out.push([row]);
    else out.at(-1)?.push(row);
  }
  return out;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MARK = /^(\d{1,3}|XXX|STD|SMA|SUB|DBT|LSS)$/;

/** The month grid: a row of month names, then one row per year. Null when it cannot be read whole. */
export function readGrid(rows: Row[]): Record<string, string> | null {
  const head = rows.findIndex((r) => r.filter((p) => MONTHS.includes(norm(p.text).slice(0, 3))).length >= 6);
  if (head < 0) return null;
  const columns = rows[head]!.filter((p) => MONTHS.includes(norm(p.text).slice(0, 3)))
    .map((p) => ({ month: MONTHS.indexOf(norm(p.text).slice(0, 3)) + 1, mid: p.x + p.width / 2 }));
  const gap = Math.min(...columns.slice(1).map((c, i) => Math.abs(c.mid - columns[i]!.mid)));
  const grid: Record<string, string> = {};
  for (const row of rows.slice(head + 1)) {
    const year = /^(19|20)\d{2}$/.exec(row[0]!.text)?.[0];
    if (!year) {
      if (MONTHS.includes(norm(row[0]!.text).slice(0, 3))) continue; // The header again, after a page break.
      break;
    }
    for (const p of row.slice(1)) {
      if (DASH.test(p.text)) continue;
      const mid = p.x + p.width / 2;
      const c = columns.reduce((a, b) => (Math.abs(b.mid - mid) < Math.abs(a.mid - mid) ? b : a));
      const mark = p.text.toUpperCase();
      // A mark between two columns, or one we do not know, makes the whole grid unsafe to use.
      if (Math.abs(c.mid - mid) > gap * 0.4 || !MARK.test(mark)) return null;
      const key = `${year}-${String(c.month).padStart(2, '0')}`;
      if (grid[key]) return null;
      grid[key] = /^\d+$/.test(mark) ? mark.padStart(3, '0') : mark;
    }
  }
  return grid;
}

export interface ParsedAccount {
  account: Account;
  /** The entry's own text, row by row, for the AI repair step. It is masked before use. */
  text: string;
}

const isAccountStart = (row: Row) => {
  const names = row.map((p) => norm(p.text));
  return names.includes('MEMBER NAME') && names.includes('ACCOUNT NUMBER');
};

function readAccount(rows: Row[], ref: string): ParsedAccount {
  const values = new Map<AccountField, string | number | null>();
  const put = (field: AccountField, text: string) => {
    const v = readValue(field, text);
    if (v !== undefined && !values.has(field)) values.set(field, v);
  };
  const bodyAt = rows.findIndex((r, i) => i > 0 && r.some((p) => LABELS[norm(p.text)]));
  const isHeading = (r: Row) => r.length === 1 && /^(ACCOUNT DETAILS|DATES|COLLATERAL AND STATUS)$/.test(norm(r[0]!.text));
  const top = rows.slice(0, bodyAt < 0 ? rows.length : bodyAt).filter((r) => !isHeading(r));
  const first = table(top, [norm(rows[0]![0]!.text)])[0] ?? {};
  for (const [name, field] of Object.entries(HEAD)) if (first[name]) put(field, first[name]);

  rows.forEach((row, i) => {
    const below = rows[i + 1] ?? [];
    const labels = row.map((p) => {
      // A label can wrap: WRITTEN-OFF AMOUNT / (PRINCIPAL).
      const more = below.find((q) => Math.abs(q.x - p.x) < 2 && wraps(p, q));
      return LABELS[norm(`${p.text} ${more?.text ?? ''}`)] ?? LABELS[norm(p.text)];
    });
    row.forEach((label, j) => {
      const field = labels[j];
      if (!field) return;
      const next = labels.findIndex((l, k) => k > j && l);
      const parts = row.slice(j + 1, next < 0 ? undefined : next);
      const start = parts[0];
      if (!start || start.x < right(label) - 1) return;
      const more = below.filter((q) => Math.abs(q.x - start.x) < 2 && wraps(start, q) && !LABELS[norm(q.text)]);
      put(field, [...parts, ...more].map((p) => p.text).join(' '));
    });
  });
  const grid = readGrid(rows);

  const unread = ACCOUNT_FIELDS.filter((f) => (f === 'payment_history' ? grid === null : !values.has(f)));
  const account = {
    ref,
    ...Object.fromEntries(ACCOUNT_FIELDS.map((f) => [f, values.get(f) ?? null])),
    payment_history: grid ?? {},
    ...(unread.length ? { unread } : {}),
  } as unknown as Account;
  return { account, text: rows.map((r) => r.map((p) => p.text).join(' | ')).join('\n') };
}

/** The value beside a label, or under it. */
function beside(rows: Row[], names: RegExp): string | null {
  for (const [i, row] of rows.entries()) {
    const j = row.findIndex((p) => names.test(norm(p.text)));
    if (j < 0) continue;
    const v = row[j + 1]?.text ?? rows[i + 1]?.find((p) => Math.abs(p.x - row[j]!.x) < 3)?.text;
    return v && !DASH.test(v) ? v : null;
  }
  return null;
}

export type Unsupported = { kind: 'scan' } | { kind: 'notReport' } | { kind: 'otherBureau'; bureau: string };
export type Parsed = { kind: 'report'; report: Report; accounts: ParsedAccount[] };

export function parseReport(pages: PageText[]): Parsed | Unsupported {
  const pieces = stackPages(pages);
  const all = pages.flatMap((p) => p.pieces.map((x) => x.text)).join(' ');
  if (all.replace(/\s/g, '').length < 20) return { kind: 'scan' };
  const rows = toRows(pieces);
  const parts: Record<Section | 'top', Row[]> = {
    top: [], personal: [], contact: [], employment: [], accounts: [], enquiries: [], end: [],
  };
  let now: Section | 'top' = 'top';
  const found = new Set<Section>();
  for (const row of rows) {
    const s = sectionOf(row);
    if (s) {
      now = s;
      found.add(s);
    } else parts[now].push(row);
  }
  const reportish = found.has('accounts') || rows.some(isAccountStart) || found.size >= 2;
  const other = /\b(EXPERIAN|EQUIFAX|CRIF)\b/i.exec(all)?.[1];
  if (other && !/\b(CIBIL|TRANSUNION)\b/i.test(all) && (reportish || /credit|score/i.test(all))) {
    return { kind: 'otherBureau', bureau: other[0]!.toUpperCase() + other.slice(1).toLowerCase() };
  }
  if (!reportish) return { kind: 'notReport' };

  const accountRows = parts.accounts;
  const starts = accountRows.flatMap((r, i) => (isAccountStart(r) ? [i] : []));
  const accounts = starts.map((from, n) => readAccount(accountRows.slice(from, starts[n + 1]), `A${n + 1}`));

  const person = split(parts.personal, ['NAME', 'IDENTIFICATION TYPE']);
  const pick = (tables: Row[][], first: string) => {
    const t = tables.find((x) => norm(x[0]![0]!.text) === first);
    return t ? table(t, [first]) : [];
  };
  const who = pick(person, 'NAME')[0] ?? {};
  const contact = split(parts.contact, ['ADDRESS', 'TELEPHONE NUMBER TYPE']);
  const phones = pick(contact, 'TELEPHONE NUMBER TYPE');
  const work = table(parts.employment, ['ACCOUNT TYPE'])[0] ?? {};
  const score = beside(parts.top, /^SCORE\b/);

  const report: Report = {
    report_date: beside(parts.top, /^(REPORT )?DATE$/),
    control_number: beside(parts.top, /^(REPORT )?CONTROL NUMBER$/),
    score: score && /^\d{3}$/.test(score) ? Number(score) : null,
    personal: {
      name: cell(who, 'NAME'), date_of_birth: cell(who, 'DATE OF BIRTH'), gender: cell(who, 'GENDER'),
      identification: pick(person, 'IDENTIFICATION TYPE').flatMap((r): Identification[] => {
        const type = cell(r, 'IDENTIFICATION TYPE');
        return type ? [{ type, number: cell(r, 'NUMBER'), issue_date: cell(r, 'ISSUE DATE'), expiration_date: cell(r, 'EXPIRATION DATE') }] : [];
      }),
    },
    contact: {
      addresses: pick(contact, 'ADDRESS').flatMap((r): Address[] => {
        const address = cell(r, 'ADDRESS');
        return address ? [{ address, category: cell(r, 'CATEGORY'), status: cell(r, 'STATUS'), date_reported: cell(r, 'DATE REPORTED') }] : [];
      }),
      telephones: phones.flatMap((r) => {
        const number = cell(r, 'TELEPHONE NUMBER');
        return number ? [{ type: cell(r, 'TELEPHONE NUMBER TYPE'), number }] : [];
      }),
      emails: phones.flatMap((r) => cell(r, 'EMAIL ADDRESS') ?? []),
    },
    employment: {
      account_type: cell(work, 'ACCOUNT TYPE'), date_reported: cell(work, 'DATE REPORTED'),
      occupation: cell(work, 'OCCUPATION'), income: cell(work, 'INCOME'), frequency: cell(work, 'FREQUENCY'),
      income_indicator: cell(work, 'INCOME INDICATOR'),
    } satisfies Employment,
    accounts: accounts.map((a) => a.account),
    enquiries: table(parts.enquiries, ['MEMBER NAME']).flatMap((r): Enquiry[] => {
      const member_name = cell(r, 'MEMBER NAME');
      const date = cell(r, 'DATE OF ENQUIRY');
      const amount = readValue('sanctioned_amount', r['ENQUIRY AMOUNT'] ?? '-');
      return member_name || date
        ? [{ member_name, date, purpose: cell(r, 'ENQUIRY PURPOSE'), amount: typeof amount === 'number' ? amount : null }] : [];
    }),
  };
  return { kind: 'report', report, accounts };
}
