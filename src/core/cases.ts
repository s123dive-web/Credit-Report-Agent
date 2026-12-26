// A case is one dispute the borrower has sent. Only what the case needs is kept (O2.4).
import { clockState, type ClockState } from './clock';
import type { Day } from './dates';
import { routeFor, type Route } from './routes';
import type { ErrorType, Evidence, Flag, Report } from './types';

export interface Case {
  id: string;
  /** The sample report's number, or null for the borrower's own report. */
  sample: number | null;
  errorType: ErrorType;
  route: Route;
  lender: string | null;
  accountType: string | null;
  dateOpened: string | null;
  last4: string | null;
  /** The fields the flag rests on. Account numbers are cut to their last four characters. */
  evidence: Evidence[];
  answer: string;
  letters: { lender: string | null; bureau: string | null };
  filed: Day;
  fixedOn: Day | null;
  /** The claim as last edited, or null while it is still the template. */
  claim: string | null;
  /** The day the borrower said the claim was sent. `claim` then holds the text as it was sent. */
  claimedOn: Day | null;
}

const last4 = (n: string | null) => (n ? n.slice(-4) : null);

export function makeCase(
  id: string, sample: number | null, report: Report, flag: Flag, evidence: Evidence[], answer: string,
  letters: Case['letters'], filed: Day,
): Case {
  const a = report.accounts.find((x) => x.ref === flag.account);
  return {
    id, sample, errorType: flag.error_type, route: routeFor(flag.error_type),
    lender: a?.member_name ?? null, accountType: a?.account_type ?? null,
    dateOpened: a?.date_opened ?? null, last4: last4(a?.account_number ?? null),
    evidence: evidence.map((e) =>
      (e.field === 'account_number' ? { ...e, value: last4(e.value as string | null) } : e)),
    answer, letters, filed, fixedOn: null, claim: null, claimedOn: null,
  };
}

export const caseClock = (c: Case, today: Day): ClockState => clockState(c.filed, c.fixedOn ?? today);
