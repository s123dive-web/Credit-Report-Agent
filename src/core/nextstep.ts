// The tracker's one next step. Plain rules, no AI.
import type { Case } from './cases';
import type { ClockState } from './clock';
import type { Day } from './dates';

export interface Tracked { c: Case; clock: ClockState; today: Day }
export type NextStep =
  /** Time is up: has it been fixed? */
  | ({ kind: 'ask' } & Tracked)
  /** Not fixed: the claim is ready to send. */
  | ({ kind: 'claim' } & Tracked)
  /** Another letter is ready to send. */
  | { kind: 'letter' }
  /** Fixed, but after the 30 days, and nothing claimed yet. */
  | ({ kind: 'late' } & Tracked)
  | { kind: 'wait'; until: Day }
  /** The claim is sent and nothing else is running. */
  | ({ kind: 'claimed' } & Tracked)
  | { kind: 'done' };

export interface Known {
  /** Letters still to send. */
  letters: number;
  /** The dispute on show: its own step comes first. */
  shown?: string | null;
  /** Disputes the borrower said are not fixed yet. */
  claiming: string[];
  /** Late fixes the borrower does not want to claim for. */
  skipped: string[];
}

export function nextStep(all: Tracked[], { letters, shown, claiming, skipped }: Known): NextStep {
  const own = (x: Tracked): NextStep | null => {
    if (!x.clock.daysLate || x.c.claimedOn !== null) return null;
    if (x.c.fixedOn !== null) return skipped.includes(x.c.id) ? null : { kind: 'late', ...x };
    return { kind: claiming.includes(x.c.id) || x.c.claim !== null ? 'claim' : 'ask', ...x };
  };
  const chosen = all.find((x) => x.c.id === shown);
  const first = chosen && own(chosen);
  if (first) return first;
  const steps = all.map(own).filter((s) => s !== null);
  const of = (kind: NextStep['kind']) => steps.find((s) => s.kind === kind);
  const until = all.filter((x) => x.c.fixedOn === null && !x.clock.daysLate)
    // On day 21 itself the lender's date is today, so the wait is for day 30.
    .map((x) => (x.today < x.clock.lenderDue ? x.clock.lenderDue : x.clock.finalDue)).sort((a, b) => a - b)[0];
  const claimed = all.find((x) => x.c.fixedOn === null && x.c.claimedOn !== null);
  return of('ask') ?? of('claim') ?? (letters ? { kind: 'letter' } : null) ?? of('late')
    ?? (until !== undefined ? { kind: 'wait', until } : claimed ? { kind: 'claimed', ...claimed } : { kind: 'done' });
}
