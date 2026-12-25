import { describe, expect, it } from 'vitest';
import { clockState, isStale } from '../../src/core/clock';
import { addMonths, formatDate, monthOf, parseDate, todayInIndia } from '../../src/core/dates';

const d = (s: string) => parseDate(s)!;

describe('parseDate', () => {
  it.each(['05/02/2023', '5/2/2023', '05-02-2023', '05.02.2023', '05 Feb 2023', '5 February 2023', '05-FEB-2023', '2023-02-05'])(
    'reads %s as 5 February 2023', (s) => expect(formatDate(d(s))).toBe('05/02/2023'));
  it.each(['31/02/2026', '29/02/2023', '12/31/2026', '00/01/2026', '05/02/23', '05/02-2023', 'soon', '-', '', null])(
    'treats %s as unknown', (s) => expect(parseDate(s)).toBeNull());
  it('knows leap days', () => expect(formatDate(d('29/02/2024'))).toBe('29/02/2024'));
});

describe('calendar helpers', () => {
  it('clamps month ends', () => {
    expect(formatDate(addMonths(d('31/03/2026'), -1))).toBe('28/02/2026');
    expect(formatDate(addMonths(d('29/02/2024'), -12))).toBe('28/02/2023');
    expect(formatDate(addMonths(d('15/01/2026'), -1))).toBe('15/12/2025');
  });
  it('gives the grid month', () => expect(monthOf(d('14/03/2026'))).toBe('2026-03'));
  it('uses the Indian calendar date around midnight', () => {
    expect(formatDate(todayInIndia(new Date('2026-12-25T18:29:59Z')))).toBe('25/12/2026');
    expect(formatDate(todayInIndia(new Date('2026-12-25T18:30:00Z')))).toBe('26/12/2026');
  });
});

describe('30-day clock', () => {
  it('sent on 3 Jan ends on 2 Feb', () => {
    const c = clockState(d('03/01/2027'), d('03/01/2027'));
    expect(formatDate(c.finalDue)).toBe('02/02/2027');
    expect(formatDate(c.lenderDue)).toBe('24/01/2027');
    expect(c).toMatchObject({ dayNumber: 0, daysLeft: 30, phase: 'lender' });
  });
  it('crosses a leap day', () => expect(formatDate(clockState(d('15/02/2028'), d('15/02/2028')).finalDue)).toBe('16/03/2028'));
  it.each([
    [21, 'lender', 0, 0], [22, 'bureau', 0, 0], [29, 'bureau', 0, 0], [30, 'bureau', 0, 0],
    [31, 'overdue', 1, 100], [40, 'overdue', 10, 1000],
  ])('day %i: %s, %i days late, Rs %i', (n, phase, daysLate, amountOwed) => {
    const filed = d('26/12/2026');
    expect(clockState(filed, filed + n)).toMatchObject({ dayNumber: n, phase, daysLate, amountOwed });
  });
  it('never goes negative', () => expect(clockState(100, 90)).toMatchObject({ dayNumber: 0, amountOwed: 0 }));
});

it('a report is stale after 60 days, not on day 60', () => {
  expect(isStale(100, 160)).toBe(false);
  expect(isStale(100, 161)).toBe(true);
});
