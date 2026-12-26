// Sample mode is bundled with the app, so it needs no network and no backend.
import key from '../../sample-data/answer-key.json';
import r1 from '../../sample-data/sample-credit-report-1-closed-still-active.json';
import r2 from '../../sample-data/sample-credit-report-2-wrong-overdue-and-status.json';
import r3 from '../../sample-data/sample-credit-report-3-duplicate-and-not-yours.json';
import r4 from '../../sample-data/sample-credit-report-4-details-dates-late-update.json';
import r5 from '../../sample-data/sample-credit-report-5-clean-but-stale.json';
import { parseDate, type Day } from '../core/dates';
import type { Wording } from '../core/letters';
import type { BorrowerInput, Report } from '../core/types';
import letters from './sample-letters.json';

const FIELDS = ['report_date', 'control_number', 'score', 'personal', 'contact', 'employment', 'accounts', 'enquiries'] as const;
const reports = [r1, r2, r3, r4, r5] as unknown as (Report & { id: number })[];

export const SAMPLE_IDS = [1, 2, 3, 4, 5] as const;
export const DEMO_DAY: Day = parseDate(key.demo_date)!;

export function sampleReport(id: number): Report {
  const r = reports.find((x) => x.id === id)!;
  return structuredClone(Object.fromEntries(FIELDS.map((f) => [f, r[f]]))) as unknown as Report;
}

/** What the sample's borrower would tell us. The answer key supplies it, so nothing has to be typed. */
export function sampleInput(id: number): BorrowerInput {
  const k = key.reports.find((r) => r.report === id)! as unknown as {
    borrower_entered_details?: BorrowerInput['corrections'];
    expected_flags: { account: string | null; error_type: string }[];
  };
  const notMine = k.expected_flags.filter((f) => f.error_type === 'not_your_loan').map((f) => f.account!);
  return {
    ...(k.borrower_entered_details ? { corrections: { ...k.borrower_entered_details } } : {}),
    ...(notMine.length ? { notMine } : {}),
  };
}

/** AI-written wording, committed after the owner runs `npm run letters:samples`. Empty until then. */
export const sampleWording = (id: number, flagKey: string): Wording | undefined =>
  (letters as Record<string, Wording>)[`${id}:${flagKey}`];
