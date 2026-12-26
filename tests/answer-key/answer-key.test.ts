import { describe, expect, it } from 'vitest';
import { REPORT_MAX_AGE_DAYS } from '../../src/config';
import { isStale, reportAge } from '../../src/core/clock';
import { parseDate } from '../../src/core/dates';
import { enquiriesToAskAbout, hasSource, runChecks } from '../../src/core/engine';
import { routeFor, type Route } from '../../src/core/routes';
import type { BorrowerInput } from '../../src/core/types';
import { answerKey, sample } from '../samples';

const ROUTE_TEXT: Record<Route, string> = {
  lender: 'lender',
  bureau: 'bureau',
  lender_cc_bureau: 'lender, with a copy to the bureau',
  lender_and_bureau: 'lender and bureau',
};
const today = parseDate(answerKey.demo_date)!;
const order = (a: string, b: string) => a.localeCompare(b);

it('covers all five samples', () => {
  expect(answerKey.reports.map((r) => r.report)).toEqual([1, 2, 3, 4, 5]);
  expect(answerKey.report_age_limit_days).toBe(REPORT_MAX_AGE_DAYS);
});

describe.each(answerKey.reports)('sample report $report', (key) => {
  const report = sample(key.report);
  // What the borrower says in sample mode: which entries are not theirs, and their right details.
  const input: BorrowerInput = {
    corrections: key.borrower_entered_details,
    notMine: key.expected_flags.filter((f) => f.error_type === 'not_your_loan').map((f) => f.account!),
  };
  const { flags, unreadable } = runChecks(report, input);

  it('raises exactly the expected flags and nothing else', () => {
    const id = (f: { account: string | null; error_type: string; detection: string }) =>
      `${f.account} ${f.error_type} ${f.detection}`;
    expect(flags.map(id).sort(order)).toEqual(key.expected_flags.map(id).sort(order));
  });

  it('never flags an entry listed in not_errors', () => {
    for (const ok of key.not_errors) expect(flags.filter((f) => f.account === ok.account)).toEqual([]);
  });

  it('picks the expected route and lender for each flag', () => {
    for (const f of flags) {
      const want = key.expected_flags.find((k) => k.account === f.account && k.error_type === f.error_type)!;
      expect(ROUTE_TEXT[routeFor(f.error_type)]).toBe(want.route);
      if (want.lender) expect(report.accounts.find((a) => a.ref === f.account)!.member_name).toBe(want.lender);
    }
  });

  it('ties every flag to fields that are in the report (M2)', () => {
    for (const f of flags) expect(hasSource(report, f)).toBe(true);
    expect(unreadable).toEqual([]);
  });

  it('asks about exactly the expected enquiries', () => {
    const asked = enquiriesToAskAbout(report, input.notMine).map((q) => `${q.enquiry.date} ${q.enquiry.member_name}`);
    const want = (key.enquiries_to_ask_about ?? []).map((q) => `${q.date} ${q.member_name}`);
    expect(asked.sort(order)).toEqual(want.sort(order));
  });

  it('judges freshness as the key does', () => {
    expect(isStale(parseDate(report.report_date)!, today)).toBe(!key.report_fresh_enough);
  });
});

it('report 5 is 107 days old on the demo date', () => {
  expect(reportAge(parseDate(sample(5).report_date)!, today)).toBe(107);
});
