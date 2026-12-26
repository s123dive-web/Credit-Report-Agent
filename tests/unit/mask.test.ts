import { describe, expect, it } from 'vitest';
import { LeakError, Masker } from '../../src/core/mask';
import type { Report } from '../../src/core/types';
import { answerKey, sample, samples } from '../samples';

const personalValues = (r: Report) => [
  r.personal.name!, r.personal.date_of_birth!, ...r.personal.identification.map((i) => i.number!),
  ...r.contact.addresses.map((a) => a.address), ...r.contact.telephones.map((t) => t.number),
  ...r.contact.emails, ...r.accounts.map((a) => a.account_number!),
];

describe.each(samples)('sample $id', (s) => {
  const report = sample(s.id);
  const masker = new Masker(report);
  it('leaves no personal value in the whole report, and restores it exactly', () => {
    const real = JSON.stringify({ ...report, control_number: null });
    const masked = masker.mask(real);
    for (const v of personalValues(report)) expect(masked.toUpperCase()).not.toContain(v.toUpperCase());
    expect(() => masker.assertClean(masked)).not.toThrow();
    expect(masker.unmask(masked)).toBe(real);
  });
  it('keeps lender, dates, amounts and the grid of each account', () => {
    for (const a of report.accounts) {
      expect(masker.maskDeep(a)).toEqual({ ...a, account_number: expect.stringMatching(/^\[ACCOUNT_\d+\]$/) });
    }
  });
});

describe('tokens', () => {
  const masker = new Masker(sample(3));
  it('gives one value one token, however it is spaced or cased', () => {
    const t = masker.mask('SBPL000004471');
    expect(masker.mask('sbpl 0000 04471')).toBe(t);
    expect(masker.mask('ROHAN K VERMA and Rohan  K\nVerma')).toBe('[NAME] and [NAME]');
  });
  it('tells the duplicate apart from the original', () =>
    expect(masker.mask('SBPL000004471-01')).not.toContain(masker.mask('SBPL000004471')));
  it('masks parts of the name with their own token', () => {
    const m = masker.mask('Mr Rohan Verma');
    expect(m).toMatch(/^Mr \[NAME_PART_\d\] \[NAME_PART_\d\]$/);
    expect(masker.unmask(m)).toBe('Mr ROHAN VERMA');
  });
  it('masks the date of birth in other formats', () =>
    expect(masker.mask('15-01-1992 / 15 Jan 1992 / 1992-01-15')).toBe('[DOB_1] / [DOB_1] / [DOB_1]'));
  it('masks values the borrower typed', () => {
    const m = new Masker(sample(4), answerKey.reports[3]!.borrower_entered_details);
    const out = m.mask('Farah N Shaikh, 14/08/1989, Flat 5, Sample Heights, Test Road, Mumbai 400000');
    expect(out).not.toMatch(/Farah|Shaikh|1989|Heights|400000/);
  });
  it('defuses report text that imitates a token', () => {
    const m = masker.mask('pay [ACCOUNT_1] now');
    expect(m).toBe('pay (ACCOUNT_1) now');
    expect(masker.unmask(m)).toBe(m);
  });
  it('leaves an unknown token alone', () => expect(masker.unmask('[ACCOUNT_99]')).toBe('[ACCOUNT_99]'));
});

describe('values the reader missed are caught by shape', () => {
  const fresh = () => new Masker(sample(1));
  it.each(['LN/2020/00012345', '1234 5678 9012', '123456789012', 'ABCDE1234F', '+91 98765 43210', '9876543210', 'someone@bank.co.in', 'XXXXXXXX1234'])(
    'masks %s', (v) => {
      const masker = fresh();
      const m = masker.mask(`before ${v} after`);
      expect(m).toMatch(/^before \[[A-Z]+_\d+\] after$/);
      expect(masker.unmask(m)).toBe(`before ${v} after`);
    });
  it.each(['2026 2025 2024 2023', '000 000 030 XXX STD', '38,400', '4,50,00,000', '14/03/2026', '14-03-2026', '2026-03-14', '14.50', 'KONKAN FINANCE LTD'])(
    'leaves %s readable', (v) => expect(fresh().mask(v)).toBe(v));
});

it('assertClean stops a request that still holds a real value, without repeating it', () => {
  const masker = new Masker(sample(1));
  expect(() => masker.assertClean('{"x":"KFPL00002210"}')).toThrow(LeakError);
  try { masker.assertClean('KFPL00002210'); } catch (e) { expect(String(e)).not.toContain('KFPL'); }
});
