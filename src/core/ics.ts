import type { Case } from './cases';
import { LENDER_DAYS, RESOLUTION_DAYS } from '../config';
import { formatDate, type Day } from './dates';

const stamp = (day: Day) => formatDate(day).split('/').reverse().join('');
/** RFC 5545: commas, semicolons, backslashes and line breaks are escaped; lines fold at 75 bytes. */
const text = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 74) {
      out.push(part);
      part = ' ';
      size = 1;
    }
    part += ch;
    size += n;
  }
  return [...out, part].join('\r\n');
}

/** Two all-day events: the lender's 21 days and the full 30 days. */
export const calendarFile = (c: Case, title21: string, title30: string) => calendarOf([{ c, title21, title30 }]);

/** The same two events for each dispute, in one file. */
export function calendarOf(list: { c: Case; title21: string; title30: string }[]): string {
  const event = (c: Case, n: number, title: string) => [
    'BEGIN:VEVENT',
    `UID:${stamp(c.filed)}-${n}-${c.id.replace(/[^A-Za-z0-9]/g, '-')}@credit-report-dispute-agent`,
    `DTSTAMP:${stamp(c.filed)}T000000Z`,
    `DTSTART;VALUE=DATE:${stamp(c.filed + n)}`,
    `DTEND;VALUE=DATE:${stamp(c.filed + n + 1)}`,
    `SUMMARY:${text(title)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(title)}`, 'TRIGGER:PT9H', 'END:VALARM',
    'END:VEVENT',
  ];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Credit Report Dispute Agent//EN',
    ...list.flatMap(({ c, title21, title30 }) => [...event(c, LENDER_DAYS, title21), ...event(c, RESOLUTION_DAYS, title30)]), 'END:VCALENDAR', '']
    .map(fold).join('\r\n');
}
