// The rule engine: every check in section O3, in plain code, on the real values, in the browser.
// A flag is a question for the borrower, never a verdict. Nothing here drafts or sends anything.
import { addMonths, monthOf, parseDate, type Day } from './dates';
import { bySeriousness } from './routes';
import type { Account, AccountField, BorrowerInput, Enquiry, ErrorType, Evidence, Flag, Report } from './types';

const STALE_REPORTING_DAYS = 60;
const ENQUIRY_MONTHS = 12;
const ENQUIRY_TO_ACCOUNT_DAYS = 90;

export interface Unreadable {
  account: string;
  fields: AccountField[];
}
export interface EngineResult {
  /** Most serious first. */
  flags: Flag[];
  /** Entries where a check was skipped because a field it needs could not be read. */
  unreadable: Unreadable[];
}

const AUTO: ReadonlySet<ErrorType> = new Set([
  'balance_after_closure', 'late_mark_after_closure', 'closing_date_before_opening_date',
  'duplicate_entry', 'wrong_personal_details',
]);
const flag = (account: string | null, error_type: ErrorType, evidence: Evidence[]): Flag => ({
  account, error_type, detection: AUTO.has(error_type) ? 'auto' : 'ask', evidence,
});

const LATE_CLASSES = new Set(['SMA', 'SUB', 'DBT', 'LSS']);
const KNOWN_MARK = /^(\d{1,3}|XXX|STD|SMA|SUB|DBT|LSS)$/;
const isLate = (mark: string) => LATE_CLASSES.has(mark) || (/^\d+$/.test(mark) && Number(mark) > 0);

const above = (n: number | null): n is number => n !== null && n > 0;
/** Case, spacing and punctuation differences do not make two texts different. */
export const plain = (s: string | null) => (s ?? '').toUpperCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

const DATE_FIELDS = [
  'date_opened', 'date_of_last_payment', 'date_closed', 'date_reported_and_certified',
] as const satisfies readonly AccountField[];

/** Fields we cannot rely on: not read, or read as something that is not a real value. */
function unknownFields(a: Account): Set<AccountField> {
  const unknown = new Set<AccountField>(a.unread ?? []);
  for (const f of DATE_FIELDS) if (a[f] !== null && parseDate(a[f]) === null) unknown.add(f);
  if (Object.values(a.payment_history).some((m) => !KNOWN_MARK.test(m))) unknown.add('payment_history');
  return unknown;
}

function checkAccount(a: Account, reportDay: Day | null) {
  const flags: Flag[] = [];
  const unknown = unknownFields(a);
  const blocked = new Set<AccountField>();
  /** True when every field a check needs is known. Otherwise the check is skipped and noted. */
  const known = (...fields: AccountField[]) => {
    const missing = fields.filter((f) => unknown.has(f));
    missing.forEach((f) => blocked.add(f));
    return missing.length === 0;
  };
  const ev = (...fields: AccountField[]): Evidence[] =>
    fields.map((field) => ({ account: a.ref, field, value: a[field] as string | number | null }));
  const marks = (months: string[]): Evidence[] =>
    months.map((m) => ({ account: a.ref, field: `payment_history.${m}`, value: a.payment_history[m]! }));

  const opened = parseDate(a.date_opened);
  const closed = parseDate(a.date_closed);
  const lastPaid = parseDate(a.date_of_last_payment);
  const reported = parseDate(a.date_reported_and_certified);

  // Without the closing date almost nothing can be said about an entry, so stop there.
  if (!known('date_closed')) return { flags, blocked };

  if (closed !== null) {
    const amounts = (['current_balance', 'amount_overdue'] as const).filter((f) => above(a[f]));
    if (amounts.length) flags.push(flag(a.ref, 'balance_after_closure', ev('date_closed', ...amounts)));
    else known('current_balance', 'amount_overdue');

    if (known('date_opened') && opened !== null && closed < opened) {
      flags.push(flag(a.ref, 'closing_date_before_opening_date', ev('date_opened', 'date_closed')));
    }
  } else if (
    known('credit_limit') && a.credit_limit === null &&
    known('current_balance') && a.current_balance === 0 &&
    known('date_reported_and_certified') && reported !== null &&
    reportDay !== null && reportDay - reported > STALE_REPORTING_DAYS
  ) {
    flags.push(flag(a.ref, 'closed_still_open',
      ev('current_balance', 'date_closed', 'date_of_last_payment', 'date_reported_and_certified')));
  }

  // At most one flag about payment marks, in this order.
  if (known('payment_history')) {
    const late = Object.keys(a.payment_history).filter((m) => isLate(a.payment_history[m]!)).sort();
    if (closed !== null) {
      const after = late.filter((m) => m > monthOf(closed));
      if (after.length) {
        flags.push(flag(a.ref, 'late_mark_after_closure', [...ev('date_closed'), ...marks(after)]));
      }
    } else if (late.length && known('current_balance', 'date_of_last_payment')) {
      const repaidLate = above(a.current_balance) && lastPaid !== null &&
        late.every((m) => m > monthOf(lastPaid));
      flags.push(repaidLate
        ? flag(a.ref, 'late_update_after_repayment',
            [...ev('date_of_last_payment', 'date_closed', 'current_balance', 'amount_overdue'), ...marks(late)])
        : flag(a.ref, 'wrong_overdue_mark', marks(late)));
    }
  }

  if (known('credit_facility_status')) {
    // Longer wordings count too, such as "Post Write-off Settled" (approved by the owner).
    if (/(^| )(SETTLED|WRIT(TEN|E) OFF)( |$)/.test(plain(a.credit_facility_status))) {
      flags.push(flag(a.ref, 'wrong_status', ev('credit_facility_status')));
    }
  }
  return { flags, blocked };
}

const DUPLICATE_FIELDS = [
  'member_name', 'account_type', 'date_opened', 'sanctioned_amount', 'current_balance',
] as const satisfies readonly AccountField[];
const baseNumber = (n: string) => n.trim().toUpperCase().replace(/-\d{1,2}$/, '');

function isDuplicate(a: Account, b: Account): boolean {
  const unknown = new Set([...unknownFields(a), ...unknownFields(b)]);
  if ([...DUPLICATE_FIELDS, 'account_number' as const].some((f) => unknown.has(f))) return false;
  if (!a.account_number || !b.account_number || !a.member_name || !a.date_opened) return false;
  return plain(a.member_name) === plain(b.member_name)
    && plain(a.account_type) === plain(b.account_type)
    && parseDate(a.date_opened) === parseDate(b.date_opened)
    && a.sanctioned_amount === b.sanctioned_amount
    && a.current_balance === b.current_balance
    && baseNumber(a.account_number) === baseNumber(b.account_number);
}

function checkPersonal(report: Report, c: BorrowerInput['corrections']): Flag[] {
  if (!c) return [];
  const { personal, contact } = report;
  const evidence: Evidence[] = [];
  const add = (field: string, value: string | null) => evidence.push({ account: null, field, value });

  if (c.name?.trim() && plain(c.name) !== plain(personal.name)) add('personal.name', personal.name);
  if (c.date_of_birth?.trim()) {
    const right = parseDate(c.date_of_birth);
    if (right !== null && right !== parseDate(personal.date_of_birth)) {
      add('personal.date_of_birth', personal.date_of_birth);
    }
  }
  if (c.address?.trim() && !contact.addresses.some((x) => plain(x.address) === plain(c.address!))) {
    contact.addresses.forEach((x, i) => add(`contact.addresses.${i}.address`, x.address));
  }
  return evidence.length ? [flag(null, 'wrong_personal_details', evidence)] : [];
}

function valueAt(report: Report, e: Evidence): unknown {
  let node: unknown = e.account === null ? report : report.accounts.find((a) => a.ref === e.account);
  for (const key of e.field.split('.')) {
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, key)) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}

/** M2: a flag stands only if it names its source and the report really says that. */
export const hasSource = (report: Report, f: Flag): boolean =>
  f.evidence.length > 0 && f.evidence.every((e) => valueAt(report, e) === e.value);

export function runChecks(report: Report, input: BorrowerInput = {}): EngineResult {
  const reportDay = parseDate(report.report_date);
  const notMine = new Set(input.notMine ?? []);
  const flags: Flag[] = checkPersonal(report, input.corrections);
  const unreadable: Unreadable[] = [];

  report.accounts.forEach((a, i) => {
    // Someone else's loan gets that one flag. Asking "did you pay this late?" about it makes no sense.
    if (notMine.has(a.ref)) {
      const evidence = (['member_name', 'account_type', 'account_number', 'date_opened'] as const)
        .map((field) => ({ account: a.ref, field, value: a[field] }));
      flags.push(flag(a.ref, 'not_your_loan', evidence));
      return;
    }
    const result = checkAccount(a, reportDay);
    flags.push(...result.flags);
    if (result.blocked.size) unreadable.push({ account: a.ref, fields: [...result.blocked] });

    const twin = report.accounts.slice(0, i).find((b) => !notMine.has(b.ref) && isDuplicate(b, a));
    if (twin) {
      const fields = [...DUPLICATE_FIELDS, 'account_number'] as const;
      flags.push(flag(a.ref, 'duplicate_entry', [twin, a].flatMap((x) =>
        fields.map((field) => ({ account: x.ref, field, value: x[field] })))));
    }
  });
  return { flags: flags.filter((f) => hasSource(report, f)).sort(bySeriousness), unreadable };
}

export interface EnquiryQuestion {
  enquiry: Enquiry;
  /** Set when the enquiry belongs to the case of an account that is not the borrower's. */
  linkedAccount: string | null;
}

/** Enquiries to ask about gently. These are questions, never flags. */
export function enquiriesToAskAbout(report: Report, notMine: string[] = []): EnquiryQuestion[] {
  const reportDay = parseDate(report.report_date);
  if (reportDay === null) return [];
  const earliest = addMonths(reportDay, -ENQUIRY_MONTHS);

  return report.enquiries.flatMap((enquiry): EnquiryQuestion[] => {
    const asked = parseDate(enquiry.date);
    if (asked === null || !enquiry.member_name || asked < earliest || asked > reportDay) return [];
    const followedBy = report.accounts.filter((a) => {
      const opened = parseDate(a.date_opened);
      return plain(a.member_name) === plain(enquiry.member_name)
        && opened !== null && opened >= asked && opened - asked <= ENQUIRY_TO_ACCOUNT_DAYS;
    });
    if (!followedBy.length) return [{ enquiry, linkedAccount: null }];
    const theirs = followedBy.find((a) => notMine.includes(a.ref));
    return theirs ? [{ enquiry, linkedAccount: theirs.ref }] : [];
  });
}
