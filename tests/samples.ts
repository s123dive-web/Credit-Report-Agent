import key from '../sample-data/answer-key.json';
import r1 from '../sample-data/sample-credit-report-1-closed-still-active.json';
import r2 from '../sample-data/sample-credit-report-2-wrong-overdue-and-status.json';
import r3 from '../sample-data/sample-credit-report-3-duplicate-and-not-yours.json';
import r4 from '../sample-data/sample-credit-report-4-details-dates-late-update.json';
import r5 from '../sample-data/sample-credit-report-5-clean-but-stale.json';
import type { Account, Report } from '../src/core/types';

export const samples = [r1, r2, r3, r4, r5] as unknown as (Report & { id: number })[];
export const sample = (id: number): Report => structuredClone(samples.find((s) => s.id === id)!);

export interface KeyFlag {
  account: string | null;
  error_type: string;
  detection: string;
  route: string;
  lender?: string;
}
export interface KeyReport {
  report: number;
  expected_flags: KeyFlag[];
  not_errors: { account: string }[];
  enquiries_to_ask_about?: { date: string; member_name: string }[];
  borrower_entered_details?: { name: string; date_of_birth: string; address: string };
  report_fresh_enough: boolean;
}
export const answerKey = key as unknown as { demo_date: string; report_age_limit_days: number; reports: KeyReport[] };

/** A clean open loan, reported last month, to bend one field at a time. */
export const loan = (change: Partial<Account> = {}): Account => ({
  ...structuredClone(samples[0]!.accounts.find((a) => a.ref === 'A3')!), ref: 'T1', ...change,
});
export const reportWith = (...accounts: Account[]): Report => ({ ...sample(1), accounts });
