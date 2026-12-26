import type { ErrorType } from './types';

export type Route = 'lender' | 'bureau' | 'lender_cc_bureau' | 'lender_and_bureau';

/** The route table in section O3. Decided in code, never by the AI. */
export function routeFor(type: ErrorType): Route {
  switch (type) {
    case 'wrong_personal_details':
      return 'bureau';
    case 'duplicate_entry':
      return 'lender_cc_bureau';
    case 'not_your_loan':
      return 'lender_and_bureau';
    default:
      return 'lender';
  }
}

/** Most serious first (O4.1). The three closing-date types sit with "closed loans still open". */
const SERIOUSNESS: ErrorType[] = [
  'not_your_loan',
  'late_mark_after_closure',
  'late_update_after_repayment',
  'wrong_overdue_mark',
  'wrong_status',
  'closed_still_open',
  'balance_after_closure',
  'closing_date_before_opening_date',
  'duplicate_entry',
  'wrong_personal_details',
];
export const bySeriousness = (a: { error_type: ErrorType }, b: { error_type: ErrorType }): number =>
  SERIOUSNESS.indexOf(a.error_type) - SERIOUSNESS.indexOf(b.error_type);
