// Calendar dates only, never timestamps. A Day is the number of whole days since 1970-01-01.

export type Day = number;
const MS = 86_400_000;
const IST_OFFSET_MS = 5.5 * 3_600_000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Null when the date does not exist (31 February, month 13). */
export function dayFrom(year: number, month: number, date: number): Day | null {
  if (year < 1900 || year > 2199) return null;
  const d = new Date(Date.UTC(year, month - 1, date));
  const exists = d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === date;
  return exists ? d.getTime() / MS : null;
}

/**
 * Reads the formats an Indian report may use: DD/MM/YYYY (also with - . or spaces),
 * DD MMM YYYY, and YYYY-MM-DD. Anything else, including two-digit years and
 * month-first dates, is null: unknown, not guessed.
 */
export function parseDate(text: string | null | undefined): Day | null {
  if (!text) return null;
  const s = text.trim();
  let m = /^(\d{1,2})([/\-. ])(\d{1,2})\2(\d{4})$/.exec(s);
  if (m) return dayFrom(+m[4]!, +m[3]!, +m[1]!);
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return dayFrom(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})\.?[\s,-]+(\d{4})$/.exec(s);
  if (m) {
    const name = m[2]!.toLowerCase();
    const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
      'september', 'october', 'november', 'december'];
    const month = full.findIndex((f, i) => name === f || name === MONTHS[i] || (i === 8 && name === 'sept'));
    return month < 0 ? null : dayFrom(+m[3]!, month + 1, +m[1]!);
  }
  return null;
}

const parts = (day: Day) => {
  const d = new Date(day * MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};

/** DD/MM/YYYY */
export function formatDate(day: Day): string {
  const p = parts(day);
  return `${pad(p.d)}/${pad(p.m)}/${pad(p.y, 4)}`;
}

/** YYYY-MM, the key format of the payment grid. Sorts and compares as text. */
export function monthOf(day: Day): string {
  const p = parts(day);
  return `${pad(p.y, 4)}-${pad(p.m)}`;
}

/** Moves by calendar months, clamping to the last day of a shorter month. */
export function addMonths(day: Day, months: number): Day {
  const p = parts(day);
  const total = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Date.UTC(y, m - 1, Math.min(p.d, last)) / MS;
}

/** Today's calendar date in India, whatever the device's own time zone. */
export function todayInIndia(now: Date = new Date()): Day {
  return Math.floor((now.getTime() + IST_OFFSET_MS) / MS);
}
