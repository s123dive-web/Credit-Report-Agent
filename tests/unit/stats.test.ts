import { expect, it } from 'vitest';
import { analyse, type Progress } from '../../src/core/flow';
import { reportStats, sampleAnswers } from '../../src/core/stats';
import { SAMPLE_IDS, sampleInput, sampleReport } from '../../src/data/samples';
import { answerKey, loan, reportWith } from '../samples';

it('adds up only what the report shows', () => {
  const s = reportStats(reportWith(
    loan({ ref: 'A', current_balance: 100, amount_overdue: null, credit_limit: null, payment_history: { '2026-10': '000', '2026-11': '030' } }),
    loan({ ref: 'B', current_balance: 50, amount_overdue: 20, credit_limit: 200, date_closed: null, payment_history: { '2026-11': 'STD', '2026-09': 'XXX' } }),
    loan({ ref: 'C', current_balance: null, amount_overdue: null, credit_limit: 500, date_closed: '01/01/2026', payment_history: { '2024-01': 'SUB' } }),
  ));
  expect(s.balance).toEqual({ value: 150, partial: false });
  expect(s.overdue).toEqual({ value: 20, partial: false });
  expect(s.cardUse).toBe(25);
  expect(s.months).toHaveLength(12);
  expect(s.months.at(-1)).toEqual({ month: '2026-11', ok: 1, late: ['A'] });
  expect([s.onTime, s.marked]).toEqual([2, 3]);
});
it('says when a figure was not read, and shows none instead of zero', () => {
  const s = reportStats(reportWith(loan({ current_balance: null, amount_overdue: null, credit_limit: null, payment_history: {}, unread: ['current_balance'] })));
  expect(s.balance).toEqual({ value: null, partial: true });
  expect(s.cardUse).toBeNull();
  expect(s.months).toEqual([]);
});
it.each([...SAMPLE_IDS])('the demo answers for sample %i dispute exactly the answer key', (id) => {
  const start: Progress = { report: sampleReport(id), input: sampleInput(id), answers: {}, months: {}, aiNotes: {} };
  const p = sampleAnswers(start);
  const { flags, unknown } = analyse(p);
  expect(start.answers).toEqual({});
  expect(flags.every((f) => f.state !== 'open') && unknown.every((q) => p.answers[q.id])).toBe(true);
  expect(flags.filter((f) => f.state === 'disputed').map((f) => f.key).sort())
    .toEqual(answerKey.reports.find((r) => r.report === id)!.expected_flags.map((f) => `${f.account ?? 'details'}:${f.error_type}`).sort());
});
