import { describe, expect, it } from 'vitest';
import { caseClock, makeCase } from '../../src/core/cases';
import { calendarFile, calendarOf } from '../../src/core/ics';
import { formatDate, parseDate } from '../../src/core/dates';
import { analyse } from '../../src/core/flow';
import { sampleReport } from '../../src/data/samples';
import { DATA_VERSION, empty, load, migrate, save } from '../../src/store/storage';

function fakeStore(initial: Record<string, string> = {}, limit = Infinity): Storage {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => m.get(k) ?? null, removeItem: (k) => void m.delete(k), clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
    setItem: (k, v) => {
      if (v.length > limit) throw new DOMException('full', 'QuotaExceededError');
      m.set(k, v);
    },
  };
}
const report = sampleReport(1);
const { flag } = analyse({ report, input: {}, answers: {}, months: {}, aiNotes: {} }).flags[0]!;
const filed = parseDate('30/01/2028')!;
const made = makeCase('s1:x', 1, report, flag, flag.evidence, 'yes', { lender: 'letter', bureau: null }, filed);

describe('tracker storage', () => {
  it('comes back as saved', () => {
    const store = fakeStore();
    const data = { ...empty(), cases: [made] };
    expect(save(() => store, data)).toBe(true);
    expect(load(() => store)).toEqual({ data, persistent: true, damaged: null });
  });
  it('hands back corrupted data and keeps a copy of it', () => {
    const store = fakeStore({ 'crda:data': '{"version":2,"cases":[{"id":' });
    const first = load(() => store);
    expect(first.damaged).toContain('"cases"');
    expect(first.data.cases).toEqual([]);
    save(() => store, first.data);
    expect(load(() => store).damaged).toBe(first.damaged);
  });
  it('recovers from a save that was cut off', () => {
    const good = JSON.stringify({ ...empty(), cases: [made] });
    const store = fakeStore({ 'crda:data': good.slice(0, 40), 'crda:data:next': good });
    expect(load(() => store).data.cases).toHaveLength(1);
  });
  it('works with storage blocked or full', () => {
    const blocked = load(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(blocked).toMatchObject({ persistent: false, damaged: null });
    expect(load(() => fakeStore({}, 5)).persistent).toBe(false);
    expect(save(() => fakeStore({}, 5), empty())).toBe(false);
  });
  it('moves version 1 data up, and does not guess at a newer version', () => {
    const { fixedOn, claim, claimedOn, ...old } = made;
    void [fixedOn, claim, claimedOn];
    const up = migrate({ version: 1, cases: [old], lang: 'hi', visitor: 'v' })!;
    expect(up).toMatchObject({ version: DATA_VERSION, lang: 'hi', jump: {}, visitor: 'v' });
    expect(up.cases[0]).toMatchObject({ fixedOn: null, claim: null, claimedOn: null });
    expect(migrate({ version: 99, cases: [] })).toBeNull();
  });
});

describe('a case', () => {
  it('keeps only the allowed fields, and never a full account number', () => {
    expect(Object.keys(made).sort()).toEqual(['accountType', 'answer', 'claim', 'claimedOn', 'dateOpened', 'errorType', 'evidence',
      'filed', 'fixedOn', 'id', 'last4', 'lender', 'letters', 'route', 'sample']);
    const full = report.accounts.find((a) => a.ref === flag.account)!.account_number!;
    expect(made.last4).toBe(full.slice(-4));
    expect(JSON.stringify(made)).not.toContain(full);
  });
  it('stops the count on the day it was fixed', () => {
    expect(caseClock({ ...made, fixedOn: filed + 33 }, filed + 90).amountOwed).toBe(300);
  });
  it('puts several disputes in one calendar file', () => {
    const item = (id: string) => ({ c: { ...made, id }, title21: `21 ${id}`, title30: `30 ${id}` });
    const ics = calendarOf([item('a'), item('b')]);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(new Set(ics.match(/^UID:.*$/gm)).size).toBe(4);
  });
  it('makes a calendar file with day 21 and day 30, across a leap day', () => {
    const ics = calendarFile(made, 'Day 21, check', 'दिन 30 '.repeat(20));
    expect(formatDate(filed + 30)).toBe('29/02/2028');
    expect(ics).toContain('DTSTART;VALUE=DATE:20280220\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20280229\r\n');
    expect(ics).toContain('SUMMARY:Day 21\\, check\r\n');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
