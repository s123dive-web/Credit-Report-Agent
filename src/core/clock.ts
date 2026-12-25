// The 30-day clock and the Rs 100-a-day amount. Plain date arithmetic, no AI.
import { COMPENSATION_PER_DAY, LENDER_DAYS, REPORT_MAX_AGE_DAYS, RESOLUTION_DAYS } from '../config';
import type { Day } from './dates';

export type Phase = 'lender' | 'bureau' | 'overdue';
export interface ClockState {
  /** Days since the filing date. The filing date itself is day 0. */
  dayNumber: number;
  lenderDue: Day;
  finalDue: Day;
  /** 'lender' up to day 21, 'bureau' up to day 30, then 'overdue'. */
  phase: Phase;
  daysLeft: number;
  daysLate: number;
  /** Rupees. */
  amountOwed: number;
}

/** `end` is today, or the date the entry was fixed: the amount stops growing on that date. */
export function clockState(filed: Day, end: Day): ClockState {
  const dayNumber = Math.max(0, end - filed);
  const daysLate = Math.max(0, dayNumber - RESOLUTION_DAYS);
  return {
    dayNumber,
    lenderDue: filed + LENDER_DAYS,
    finalDue: filed + RESOLUTION_DAYS,
    phase: dayNumber <= LENDER_DAYS ? 'lender' : dayNumber <= RESOLUTION_DAYS ? 'bureau' : 'overdue',
    daysLeft: Math.max(0, RESOLUTION_DAYS - dayNumber),
    daysLate,
    amountOwed: daysLate * COMPENSATION_PER_DAY,
  };
}

export const reportAge = (reportDay: Day, today: Day): number => today - reportDay;
/** Too old for the bureau's dispute portal. Exactly 60 days old is still accepted. */
export const isStale = (reportDay: Day, today: Day): boolean =>
  reportAge(reportDay, today) > REPORT_MAX_AGE_DAYS;
