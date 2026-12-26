import { describe, expect, it } from 'vitest';
import { analyse, disputeAnswer, flagKey, type Progress } from '../../src/core/flow';
import { buildClaim, buildLetter, letterEvidence, type LetterContext } from '../../src/core/letters';
import { clockState } from '../../src/core/clock';
import { parseDate } from '../../src/core/dates';
import { mailLink } from '../../src/core/mail';
import { DEMO_DAY, SAMPLE_IDS, sampleInput, sampleReport } from '../../src/data/samples';
import { loan, reportWith } from '../samples';

const start = (id: number): Progress => ({
  report: sampleReport(id), input: sampleInput(id), answers: {}, months: {}, aiNotes: {},
});
const answered = (id: number): Progress => {
  const p = start(id);
  for (const { key, flag } of analyse(p).flags) p.answers[key] = disputeAnswer(flag.error_type);
  return p;
};
const context = (p: Progress, key: string): LetterContext => ({
  report: p.report, input: p.input, months: p.months[key] ?? null, today: DEMO_DAY,
  flag: analyse(p).flags.find((f) => f.key === key)!.flag, enquiries: analyse(p).enquiries,
});

describe('nothing is disputed without a yes (M4)', () => {
  it.each([...SAMPLE_IDS])('sample %i starts with every flag open', (id) => {
    expect(analyse(start(id)).flags.every((f) => f.state === 'open')).toBe(true);
  });
  it('parks "not sure" and closes a confirmed-correct entry (M6)', () => {
    const p = start(1);
    const [first] = analyse(p).flags;
    p.answers[first!.key] = 'unsure';
    expect(analyse(p).flags[0]!.state).toBe('parked');
    p.answers[first!.key] = 'no';
    expect(analyse(p).flags[0]!.state).toBe('correct');
    expect(analyse(p).cards[first!.flag.account!]).toBe('fine');
    p.answers[first!.key] = 'yes';
    expect(analyse(p).flags[0]!.state).toBe('disputed');
  });
  it('treats "yes, I paid late" as correct', () => {
    const p = answered(2);
    p.answers['B2:wrong_overdue_mark'] = 'yes';
    expect(analyse(p).flags.find((f) => f.key === 'B2:wrong_overdue_mark')!.state).toBe('correct');
  });
  it('confirming one account as not theirs leaves another one open', () => {
    const p = start(3);
    p.input = { ...p.input, notMine: [...p.input.notMine!, 'C1'] };
    p.answers['C1:not_your_loan'] = 'yes';
    const state = (key: string) => analyse(p).flags.find((f) => f.key === key)!.state;
    expect([state('C1:not_your_loan'), state('C3:not_your_loan')]).toEqual(['disputed', 'open']);
  });
  it('asks which months are wrong before several late marks are disputed', () => {
    const report = reportWith(loan({ payment_history: { '2026-09': '030', '2026-10': '060', '2026-11': '000' } }));
    const p: Progress = { report, input: {}, answers: {}, months: {}, aiNotes: {} };
    const { flags } = analyse(p);
    const key = flagKey(flags[0]!.flag);
    p.answers[key] = 'no';
    expect(analyse(p).flags[0]!.state).toBe('open');
    p.months[key] = ['2026-10'];
    expect(analyse(p).flags[0]!.state).toBe('disputed');
    const letter = buildLetter(context(p, key), 'lender').body;
    expect(letter).toContain('October 2026');
    expect(letter).not.toContain('September 2026');
  });
});

it('gives the verdict for sample 1', () => {
  expect(analyse(start(1)).counts).toEqual({ total: 4, fine: 2, wrong: 1, ask: 1, unread: 0 });
});

describe('letters say only what the report and the borrower said (M5)', () => {
  const cases = SAMPLE_IDS.flatMap((id) => analyse(answered(id)).flags.map((f) => [id, f.key] as const));
  it.each(cases)('sample %i %s: every number and date has a source', (id, key) => {
    const p = answered(id);
    const c = context(p, key);
    for (const to of ['lender', 'bureau'] as const) {
      const { body } = buildLetter(c, to);
      const source = JSON.stringify([p.report, p.input])
        // The circular, its date, the 30 days and today's date are fixed text, not claims about the report.
        + ' RBI/2023-24/72 26 October 2023 30 26/12/2026 '
        + letterEvidence(c).map((e) => (typeof e.value === 'number' ? e.value.toLocaleString('en-IN') : e.field)).join(' ')
        + p.report.accounts.flatMap((a) => [a.sanctioned_amount, a.current_balance, a.amount_overdue])
          .map((n) => n?.toLocaleString('en-IN')).join(' ');
      for (const token of body.match(/\d[\d,/-]*\d|\d/g) ?? []) {
        const plain = token.replace(/^0+(?=\d)/, '');
        expect(source.includes(token) || source.includes(plain), `${token} in\n${body}`).toBe(true);
      }
      expect(body).not.toMatch(/\b(undefined|null|NaN|[Ff]raud|legal action|court)\b/);
    }
  });
  it('keeps a changed account to the values as printed', () => {
    const body = buildLetter(context(answered(1), 'A1:balance_after_closure'), 'lender').body;
    expect(body).toContain('Date closed: 14/03/2026');
    expect(body).toContain('Current balance: Rs 38,400');
  });
});

describe('claim', () => {
  const filed = parseDate('01/11/2026')!;
  const claim = (days: number, fixedOn: number | null = null) => buildClaim({
    lender: 'KONKAN FINANCE LTD', accountType: 'Personal Loan', last4: '4412', sentLetter: 'x\nYours faithfully,\nANIL',
    filed, today: filed + days, fixedOn, clock: clockState(filed, fixedOn ?? filed + days),
  }).body;
  it('shows the sum', () => {
    expect(claim(40)).toContain('Days late: 10\nAmount claimed up to today: Rs 1,000');
    expect(claim(40)).toMatch(/Yours faithfully,\nANIL$/);
  });
  it('stops at the day it was fixed', () => {
    expect(claim(90, filed + 35)).toContain('Days late: 5\nAmount claimed in all: Rs 500');
  });
});

describe('mail links', () => {
  it('encodes everything a letter can contain', () => {
    const { href, short } = mailLink('help@bank.example', { subject: 'A & B?', body: 'one & two\n100% #3' }, 'cc@b.example');
    expect(short).toBe(false);
    expect(href).toBe('mailto:help@bank.example?cc=cc@b.example&subject=A%20%26%20B%3F&body=one%20%26%20two%0D%0A100%25%20%233');
  });
  it('uses a short body when the letter is too long', () => {
    const { href, short } = mailLink('a@b.co', { subject: 's', body: 'x'.repeat(3000) });
    expect(short).toBe(true);
    expect(decodeURIComponent(href)).toContain('My letter is attached or pasted below.');
  });
});
