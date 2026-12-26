// What the agent asks, in what order, and what each answer means. Pure functions of the session.
import { enquiriesToAskAbout, runChecks, type EnquiryQuestion, type Unreadable } from './engine';
import type { AccountField, BorrowerInput, ErrorType, Flag, Report } from './types';

export type Answer = 'yes' | 'no' | 'unsure';
/** Something the AI thought odd. Always a "please check this", never an error. */
export interface AiNote {
  topic: 'dates' | 'amounts' | 'status' | 'payments' | 'other';
  reason: string;
  fields: AccountField[];
}
export interface Progress {
  report: Report;
  input: BorrowerInput;
  /** Keyed by question id. */
  answers: Record<string, Answer>;
  /** Which late months the borrower says are wrong, keyed by question id. */
  months: Record<string, string[]>;
  aiNotes: Record<string, AiNote[]>;
}
export type FlagState = 'open' | 'disputed' | 'correct' | 'parked';
export interface FlagView {
  key: string;
  flag: Flag;
  state: FlagState;
}
export type Question =
  /** The borrower's details and list of accounts, on one screen. Its answers are kept as `details` and `yours`. */
  | { id: 'you'; kind: 'you' }
  | { id: string; kind: 'flag'; flag: Flag }
  | { id: string; kind: 'enquiry'; item: EnquiryQuestion };
export type CardState = 'fine' | 'wrong' | 'ask' | 'unread';

export interface Analysis {
  flags: FlagView[];
  unreadable: Unreadable[];
  enquiries: EnquiryQuestion[];
  questions: Question[];
  cards: Record<string, CardState>;
  counts: Record<CardState | 'total', number>;
}

export const flagKey = (f: Flag): string => `${f.account ?? 'details'}:${f.error_type}`;

/** The answer that means "the report is wrong". Everything else leaves the entry alone. */
export const disputeAnswer = (type: ErrorType): Answer => (type === 'wrong_overdue_mark' ? 'no' : 'yes');

export const lateMonths = (f: Flag): string[] =>
  f.evidence.filter((e) => e.field.startsWith('payment_history.')).map((e) => e.field.slice(16));

/** Late marks on one account can be partly right, so the borrower picks which ones are wrong. */
export const needsMonths = (f: Flag): boolean => f.error_type === 'wrong_overdue_mark' && lateMonths(f).length > 1;

function stateOf(f: Flag, p: Progress): FlagState {
  if (f.error_type === 'wrong_personal_details') {
    const a = p.answers.details;
    return a === undefined ? 'open' : a === 'no' ? 'disputed' : 'parked';
  }
  if (f.error_type === 'not_your_loan') {
    const a = p.answers.yours;
    return a === undefined ? 'open' : a === 'no' ? 'disputed' : 'parked';
  }
  const answer = p.answers[flagKey(f)];
  if (answer === undefined) return 'open';
  if (answer === 'unsure') return 'parked';
  if (answer !== disputeAnswer(f.error_type)) return 'correct';
  // "Some of these are wrong" is not an answer until the months are picked.
  if (needsMonths(f) && !p.months[flagKey(f)]?.length) return 'open';
  return 'disputed';
}

export function analyse(p: Progress): Analysis {
  const { flags: raw, unreadable } = runChecks(p.report, p.input);
  const flags = raw.map((flag) => ({ key: flagKey(flag), flag, state: stateOf(flag, p) }));
  const enquiries = enquiriesToAskAbout(p.report, p.input.notMine);

  // What looks wrong comes first: it is what the borrower came to settle.
  const questions: Question[] = [];
  for (const { key, flag } of flags) {
    if (flag.error_type !== 'wrong_personal_details' && flag.error_type !== 'not_your_loan') {
      questions.push({ id: key, kind: 'flag', flag });
    }
  }
  questions.push({ id: 'you', kind: 'you' });
  for (const item of enquiries) {
    if (item.linkedAccount === null) {
      questions.push({ id: `enquiry:${p.report.enquiries.indexOf(item.enquiry)}`, kind: 'enquiry', item });
    }
  }

  const cards: Record<string, CardState> = {};
  for (const a of p.report.accounts) {
    const own = flags.filter((f) => f.flag.account === a.ref);
    const wrong = own.some((f) => f.state === 'disputed' || (f.state === 'open' && f.flag.detection === 'auto'));
    const ask = own.some((f) => f.state === 'open' || f.state === 'parked') || !!p.aiNotes[a.ref]?.length;
    cards[a.ref] = wrong ? 'wrong' : ask ? 'ask' : unreadable.some((u) => u.account === a.ref) ? 'unread' : 'fine';
  }
  const count = (s: CardState) => Object.values(cards).filter((c) => c === s).length;
  return {
    flags, unreadable, enquiries, questions, cards,
    counts: {
      total: p.report.accounts.length,
      fine: count('fine'), wrong: count('wrong'), ask: count('ask'), unread: count('unread'),
    },
  };
}

export function isAnswered(q: Question, p: Progress): boolean {
  if (q.kind === 'you') return p.answers.details !== undefined && (p.answers.yours !== undefined || !p.report.accounts.length);
  const a = p.answers[q.id];
  if (a === undefined) return false;
  return !(q.kind === 'flag' && a === disputeAnswer(q.flag.error_type) && needsMonths(q.flag)
    && !p.months[q.id]?.length);
}
