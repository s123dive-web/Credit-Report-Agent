// Letters are assembled here from the report's fields and the borrower's answers, nothing else.
// The AI may supply the two wording paragraphs; facts, addresses and legal lines always come from code.
import { BUREAU_NAME, COMPENSATION_PER_DAY } from '../config';
import type { ClockState } from './clock';
import { formatDate, type Day } from './dates';
import type { EnquiryQuestion } from './engine';
import { routeFor } from './routes';
import type { Account, BorrowerInput, Evidence, Flag, Report } from './types';

export type Recipient = 'lender' | 'bureau';
/** The part of a letter the AI may word. */
export interface Wording {
  what: string;
  ask: string;
}
export interface LetterContext {
  report: Report;
  flag: Flag;
  input: BorrowerInput;
  /** Wrong late months picked by the borrower. Null means every month in the flag. */
  months: string[] | null;
  enquiries: EnquiryQuestion[];
  today: Day;
}
export interface Letter {
  subject: string;
  body: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];
export const monthName = (key: string): string => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;
export const rupees = (n: number): string => `Rs ${n.toLocaleString('en-IN')}`;

const LABELS: Partial<Record<string, string>> = {
  member_name: 'Lender', account_type: 'Account type', account_number: 'Account number',
  date_opened: 'Date opened', date_closed: 'Date closed', date_of_last_payment: 'Date of last payment',
  date_reported_and_certified: 'Date reported and certified', current_balance: 'Current balance',
  amount_overdue: 'Amount overdue', sanctioned_amount: 'Sanctioned amount',
  credit_facility_status: 'Credit facility status',
  'personal.name': 'Name', 'personal.date_of_birth': 'Date of birth',
};
const AMOUNTS = new Set(['current_balance', 'amount_overdue', 'sanctioned_amount']);

function factLine(e: Evidence): string {
  if (e.field.startsWith('payment_history.')) {
    const mark = String(e.value);
    const days = /^\d+$/.test(mark) ? `${mark} (${Number(mark)} days past due)` : mark;
    return `Payment history, ${monthName(e.field.slice(16))}: ${days}`;
  }
  const label = LABELS[e.field] ?? (e.field.startsWith('contact.addresses') ? 'Address' : e.field);
  const value = e.value === null ? 'blank'
    : AMOUNTS.has(e.field) && typeof e.value === 'number' ? rupees(e.value) : String(e.value);
  return `${label}: ${value}`;
}

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** The months this letter is about, and the evidence limited to them. */
export function letterEvidence(c: LetterContext): Evidence[] {
  if (!c.months) return c.flag.evidence;
  const wanted = new Set(c.months.map((m) => `payment_history.${m}`));
  return c.flag.evidence.filter((e) => !e.field.startsWith('payment_history.') || wanted.has(e.field));
}

const accountOf = (c: LetterContext): Account | undefined =>
  c.report.accounts.find((a) => a.ref === c.flag.account);

/** Enquiries tied to an account that is not the borrower's are part of the same letter. */
export function enquirySentence(c: LetterContext): string {
  const linked = c.enquiries.filter((q) => q.linkedAccount === c.flag.account)
    .map((q) => `an enquiry by ${q.enquiry.member_name} dated ${q.enquiry.date}`);
  return c.flag.error_type === 'not_your_loan' && linked.length
    ? `My report also shows ${list(linked)}, which I do not recognise either.` : '';
}

/** The built-in wording. Used in sample mode, and whenever the AI's wording is missing or fails a check. */
export function templateWording(c: LetterContext): Wording {
  const a = accountOf(c);
  const { corrections = {} } = c.input;
  const months = letterEvidence(c).filter((e) => e.field.startsWith('payment_history.'))
    .map((e) => monthName(e.field.slice(16)));
  const kind = (a?.account_type ?? 'account').toLowerCase();
  switch (c.flag.error_type) {
    case 'balance_after_closure':
      return {
        what: `The entry has a closing date of ${a!.date_closed}, but it still shows an amount as payable. A closed ${kind} should not carry a balance or an overdue amount.`,
        ask: 'Please check your records and correct the balance and overdue amount reported for this account.',
      };
    case 'late_mark_after_closure':
      return {
        what: `The entry has a closing date of ${a!.date_closed}, but it shows a late payment mark for ${list(months)}, after the account was closed.`,
        ask: 'Please check your records and remove the late payment mark reported after the closing date.',
      };
    case 'closing_date_before_opening_date':
      return {
        what: `The entry shows a closing date of ${a!.date_closed}, which is earlier than its opening date of ${a!.date_opened}. An account cannot close before it opens.`,
        ask: 'Please check your records and report the correct dates for this account.',
      };
    case 'duplicate_entry':
      return {
        what: 'The same loan appears twice in my report. Both entries have the same lender, type, opening date and amounts, and their account numbers differ only by a suffix. I have one such loan, not two.',
        ask: 'Please check your records and have the second entry removed, so that this loan is reported once.',
      };
    case 'closed_still_open':
      return {
        what: `I have closed this ${kind}. The entry shows a zero balance but no closing date, so it still appears as an open account.`,
        ask: 'Please check your records and report the date on which this account was closed.',
      };
    case 'late_update_after_repayment':
      return {
        what: `I repaid this ${kind} in full on ${a!.date_of_last_payment}. The entry still shows it as open with a balance, and shows late payment marks for ${list(months)}, after that date.`,
        ask: 'Please check your records, report this account as closed with a zero balance, and remove the late payment marks after the repayment date.',
      };
    case 'wrong_overdue_mark':
      return {
        what: `The entry shows a late payment for ${list(months)}. I did not pay late in ${months.length > 1 ? 'those months' : 'that month'}.`,
        ask: `Please check your payment records and correct the late payment ${months.length > 1 ? 'marks' : 'mark'} for ${list(months)}.`,
      };
    case 'wrong_status':
      return {
        what: `The entry has the status "${a!.credit_facility_status}". I repaid this ${kind} in full.`,
        ask: 'Please check your records and remove this status, so that the entry shows the account was repaid in full.',
      };
    case 'not_your_loan': {
      const linked = enquirySentence(c);
      return {
        what: `This account is not mine. I did not take this ${kind}.${linked && ` ${linked}`}`,
        ask: 'Please check your records for how this account came to be reported against my name, and have it removed from my credit report.',
      };
    }
    case 'wrong_personal_details': {
      const right = [
        corrections.name && `my name is ${corrections.name}`,
        corrections.date_of_birth && `my date of birth is ${corrections.date_of_birth}`,
        corrections.address && `my address is ${corrections.address}`,
      ].filter((x): x is string => !!x);
      return {
        what: `Some of my personal details in the report are not correct. The correct details are: ${list(right)}.`,
        ask: 'Please update my personal details in your records.',
      };
    }
  }
}

const SUBJECT: Record<Flag['error_type'], string> = {
  balance_after_closure: 'closed account still shows a balance',
  late_mark_after_closure: 'late mark after the account was closed',
  closing_date_before_opening_date: 'closing date is before the opening date',
  duplicate_entry: 'same loan reported twice',
  closed_still_open: 'closed loan still shown as open',
  late_update_after_repayment: 'repaid loan still shown as unpaid',
  wrong_overdue_mark: 'wrong late payment mark',
  wrong_status: 'wrong account status',
  not_your_loan: 'an account that is not mine',
  wrong_personal_details: 'wrong personal details',
};

export function buildLetter(c: LetterContext, to: Recipient, wording: Wording = templateWording(c)): Letter {
  const a = accountOf(c);
  const { personal, contact } = c.report;
  const { corrections = {} } = c.input;
  const name = corrections.name ?? personal.name ?? '[Your full name]';
  const subject = `Request to correct my CIBIL report: ${SUBJECT[c.flag.error_type]}`;
  const others = c.flag.evidence.filter((e) => e.account !== null && e.account !== c.flag.account);
  const base: Evidence[] = a
    ? (['member_name', 'account_type', 'account_number', 'date_opened'] as const)
        .map((field) => ({ account: a.ref, field, value: a[field] }))
    : [];
  const rest = letterEvidence(c).filter((e) =>
    !others.includes(e) && !base.some((b) => b.field === e.field && b.account === e.account));

  const body = [
    `Date: ${formatDate(c.today)}`,
    '',
    `To: ${to === 'lender' ? a?.member_name ?? 'The lender' : BUREAU_NAME}`,
    ...(routeFor(c.flag.error_type) === 'lender_cc_bureau' && to === 'lender' ? [`Copy to: ${BUREAU_NAME}`] : []),
    `Subject: ${subject}`,
    '',
    `My CIBIL report dated ${c.report.report_date ?? '[report date]'} (control number ${c.report.control_number ?? '[control number]'}) has an entry I believe is wrong.`,
    '',
    'The entry as it appears in the report:',
    ...[...base, ...rest].map(factLine),
    ...(others.length ? ['', 'The other entry for the same loan:', ...others.map(factLine)] : []),
    '',
    wording.what,
    '',
    to === 'bureau' && a ? `${wording.ask.replace('your records', 'this with the lender')}` : wording.ask,
    'Please confirm the correction to me in writing.',
    '',
    'RBI circular RBI/2023-24/72 dated 26 October 2023 says a complaint like this must be resolved within 30 calendar days of filing.',
    ...(to === 'bureau' ? [
      '',
      'My details:',
      `Date of birth: ${corrections.date_of_birth ?? personal.date_of_birth ?? '[date of birth]'}`,
      `Gender: ${personal.gender ?? '[gender]'}`,
      `Phone: ${contact.telephones[0]?.number ?? '[phone]'}`,
      `Email: ${contact.emails[0] ?? '[email]'}`,
      `Address: ${corrections.address ?? contact.addresses[0]?.address ?? '[address]'}`,
    ] : []),
    '',
    'Yours faithfully,',
    name,
  ].join('\n');
  return { subject, body };
}

export interface ClaimContext {
  lender: string | null;
  accountType: string | null;
  last4: string | null;
  /** The letter already sent. Its signature and account number are reused. */
  sentLetter: string;
  filed: Day;
  today: Day;
  fixedOn: Day | null;
  clock: ClockState;
}

export function buildClaim(c: ClaimContext): Letter {
  const lines = c.sentLetter.trimEnd().split('\n');
  const signed = lines.findLastIndex((l) => l.trim() === 'Yours faithfully,');
  const name = (signed >= 0 && lines[signed + 1]?.trim()) || '[Your full name]';
  const number = /^Account number: (.+)$/m.exec(c.sentLetter)?.[1] ?? (c.last4 ? `ending ${c.last4}` : null);
  const subject = 'Claim for delay in correcting my credit report';
  return {
    subject,
    body: [
      `Date: ${formatDate(c.today)}`,
      '',
      `To: ${c.lender ?? BUREAU_NAME}`,
      `Subject: ${subject}`,
      '',
      `On ${formatDate(c.filed)} I asked for a correction to my CIBIL report${c.accountType ? ` for this ${c.accountType.toLowerCase()}` : ''}${number ? `, account number ${number}` : ''}. The 30 calendar days for resolving it ended on ${formatDate(c.clock.finalDue)}.`,
      '',
      c.fixedOn === null
        ? `As of ${formatDate(c.today)} it has not been resolved. It is ${c.clock.daysLate} ${c.clock.daysLate === 1 ? 'day' : 'days'} late.`
        : `It was resolved on ${formatDate(c.fixedOn)}, ${c.clock.daysLate} ${c.clock.daysLate === 1 ? 'day' : 'days'} late.`,
      '',
      `RBI circular RBI/2023-24/72 dated 26 October 2023 provides for compensation of ${rupees(COMPENSATION_PER_DAY)} per calendar day of delay after 30 days, payable within 5 working days of resolution.`,
      '',
      `Days late: ${c.clock.daysLate}`,
      `Amount claimed ${c.fixedOn === null ? 'up to today' : 'in all'}: ${rupees(c.clock.amountOwed)}`,
      '',
      c.fixedOn === null
        ? 'Please correct the entry, and pay the compensation for the full period of delay.'
        : 'Please pay the compensation for the period of delay.',
      '',
      'Yours faithfully,',
      name,
    ].join('\n'),
  };
}
