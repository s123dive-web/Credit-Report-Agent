// The dashboard's figures. Each is added up from values the report shows; nothing is estimated.
import { addMonths, monthOf, parseDate } from './dates.js';
import { analyse, disputeAnswer, isAnswered, lateMonths, needsMonths, type Progress } from './flow.js';
import type { Account, AccountField, Report } from './types.js';

export const isLate = (mark: string): boolean => !['XXX', 'STD'].includes(mark) && !/^0+$/.test(mark);

export interface MonthTotal {
  month: string;
  ok: number;
  /** The entries marked late that month, by ref. */
  late: string[];
}
export interface Sum {
  /** null when no entry shows this figure. */
  value: number | null;
  /** At least one entry's figure could not be read, so the sum may be short. */
  partial: boolean;
}
export interface Stats {
  score: number | null;
  balance: Sum;
  overdue: Sum;
  /** Balance as a share of the limit, over open cards that show both. */
  cardUse: number | null;
  months: MonthTotal[];
  onTime: number;
  marked: number;
}

/** The 12 months ending with this entry's last mark. */
export function lastTwelve(last: string): string[] {
  const end = parseDate(`${last}-01`)!;
  return Array.from({ length: 12 }, (_, i) => monthOf(addMonths(end, i - 11)));
}

function sum(accounts: Account[], field: 'current_balance' | 'amount_overdue'): Sum {
  const shown = accounts.map((a) => a[field]).filter((v) => v !== null);
  return {
    value: shown.length ? shown.reduce((a, b) => a + b, 0) : null,
    partial: accounts.some((a) => a.unread?.includes(field satisfies AccountField)),
  };
}

export function reportStats({ score, accounts }: Report): Stats {
  const last = accounts.flatMap((a) => Object.keys(a.payment_history)).sort().at(-1);
  const months = (last ? lastTwelve(last) : []).map((month) => {
    const marks = accounts.map((a) => ({ ref: a.ref, mark: a.payment_history[month] }))
      .filter((x): x is { ref: string; mark: string } => x.mark !== undefined && x.mark !== 'XXX');
    const late = marks.filter((x) => isLate(x.mark)).map((x) => x.ref);
    return { month, ok: marks.length - late.length, late };
  });
  const cards = accounts.filter((a) => a.credit_limit && a.current_balance !== null && a.date_closed === null
    && !a.unread?.includes('date_closed'));
  const limit = cards.reduce((n, a) => n + a.credit_limit!, 0);
  const onTime = months.reduce((n, m) => n + m.ok, 0);
  return {
    score,
    balance: sum(accounts, 'current_balance'),
    overdue: sum(accounts, 'amount_overdue'),
    cardUse: limit ? Math.round((cards.reduce((n, a) => n + a.current_balance!, 0) / limit) * 100) : null,
    months, onTime, marked: onTime + months.reduce((n, m) => n + m.late.length, 0),
  };
}

/** Every open question answered as a sample's made-up borrower would. Sample reports only. */
export function sampleAnswers<P extends Progress>(p: P): P {
  const next = { ...p, answers: { ...p.answers }, months: { ...p.months } };
  for (const q of analyse(p).questions) {
    if (isAnswered(q, p)) continue;
    if (q.kind === 'details') next.answers[q.id] = p.input.corrections ? 'no' : 'yes';
    else if (q.kind === 'yours') next.answers[q.id] = p.input.notMine?.length ? 'no' : 'yes';
    else if (q.kind === 'enquiry') next.answers[q.id] = 'no';
    else {
      next.answers[q.id] = disputeAnswer(q.flag.error_type);
      if (needsMonths(q.flag)) next.months[q.id] = lateMonths(q.flag);
    }
  }
  return next;
}
