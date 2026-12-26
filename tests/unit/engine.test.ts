import { describe, expect, it } from 'vitest';
import { enquiriesToAskAbout, hasSource, runChecks } from '../../src/core/engine';
import { bySeriousness } from '../../src/core/routes';
import type { Account, BorrowerInput } from '../../src/core/types';
import { loan, reportWith, sample } from '../samples';

const history = (over: Record<string, string>) => ({ ...loan().payment_history, ...over });
const types = (a: Partial<Account>, input?: BorrowerInput) =>
  runChecks(reportWith(loan(a)), input).flags.map((f) => f.error_type);

describe('closed accounts', () => {
  it('flags an overdue amount after closure even with no balance', () =>
    expect(types({ date_closed: '14/03/2026', current_balance: 0, amount_overdue: 500 })).toEqual(['balance_after_closure']));
  it('ignores a late mark in the closing month or before it', () =>
    expect(types({ date_closed: '14/03/2026', current_balance: 0, payment_history: history({ '2026-02': '030', '2026-03': '030' }) })).toEqual([]));
  it.each(['SMA', 'SUB', 'DBT', 'LSS', '001'])('counts %s after closure as late', (m) =>
    expect(types({ date_closed: '14/03/2026', current_balance: 0, payment_history: history({ '2026-04': m }) })).toEqual(['late_mark_after_closure']));
  it.each(['000', 'STD', 'XXX'])('does not count %s as late', (m) =>
    expect(types({ payment_history: history({ '2026-04': m }) })).toEqual([]));
  it('accepts closing on the opening day', () =>
    expect(types({ date_opened: '14/03/2026', date_closed: '14/03/2026', current_balance: 0 })).toEqual([]));
});

describe('open accounts', () => {
  const quiet = { current_balance: 0, payment_history: {} };
  it('asks about closure only after more than 60 days of silence', () => {
    expect(types({ ...quiet, date_reported_and_certified: '19/10/2026' })).toEqual([]); // 60 days
    expect(types({ ...quiet, date_reported_and_certified: '18/10/2026' })).toEqual(['closed_still_open']); // 61
  });
  it('never asks about a card with zero balance', () =>
    expect(types({ ...quiet, credit_limit: 50000, date_reported_and_certified: '01/01/2026' })).toEqual([]));
  it('is an overdue mark when any late mark is on or before the last payment month', () =>
    expect(types({ date_of_last_payment: '28/10/2026', payment_history: history({ '2026-10': '030', '2026-11': '060' }) })).toEqual(['wrong_overdue_mark']));
  it('is a late update when every late mark comes after the last payment month', () =>
    expect(types({ date_of_last_payment: '28/10/2026', payment_history: history({ '2026-11': '030' }) })).toEqual(['late_update_after_repayment']));
  it('is an overdue mark when there is no last payment date to compare with', () =>
    expect(types({ date_of_last_payment: null, payment_history: history({ '2026-11': '030' }) })).toEqual(['wrong_overdue_mark']));
  it.each(['Settled', 'SETTLED', 'Written-off', 'Written Off', 'Post Write-off Settled', 'Written-off and Account Sold'])('asks about status %s', (s) =>
    expect(types({ credit_facility_status: s })).toEqual(['wrong_status']));
});

describe('duplicates', () => {
  const one = loan({ ref: 'T1', account_number: 'ABC0001234' });
  const other = (c: Partial<Account>) => loan({ ref: 'T2', account_number: 'ABC0001234-01', ...c });
  const dup = (c: Partial<Account>) => runChecks(reportWith(one, other(c))).flags;
  it('flags the later one', () => expect(dup({})).toMatchObject([{ account: 'T2', error_type: 'duplicate_entry' }]));
  it.each<[string, Partial<Account>]>([
    ['account number', { account_number: 'ABC0001235-01' }], ['balance', { current_balance: 1 }],
    ['opening date', { date_opened: '23/11/2019' }], ['lender', { member_name: 'OTHER BANK' }],
    ['type', { account_type: 'Personal Loan' }], ['amount', { sanctioned_amount: 1 }],
  ])('does not flag when the %s differs', (_, c) => expect(dup(c)).toEqual([]));
  it('does not flag when a compared field was unread', () => expect(dup({ unread: ['current_balance'] })).toEqual([]));
});

describe('personal details', () => {
  const run = (corrections: BorrowerInput['corrections']) => runChecks(sample(4), { corrections }).flags
    .filter((f) => f.error_type === 'wrong_personal_details');
  it('raises nothing when the borrower says all is correct', () => expect(run(undefined)).toEqual([]));
  it('raises nothing when what was typed matches the report', () =>
    expect(run({ name: 'Farah N. Shaik', date_of_birth: '14-08-1990' })).toEqual([]));
  it('raises one flag naming only the wrong field', () =>
    expect(run({ date_of_birth: '14/08/1989' })).toEqual([{
      account: null, error_type: 'wrong_personal_details', detection: 'auto',
      evidence: [{ account: null, field: 'personal.date_of_birth', value: '14/08/1990' }],
    }]));
  it('ignores a typed date it cannot read', () => expect(run({ date_of_birth: '14/08/89' })).toEqual([]));
});

describe('entries that could not be read', () => {
  it.each<[string, Partial<Account>, string]>([
    ['closing date', { date_closed: null, unread: ['date_closed'], current_balance: 0, date_reported_and_certified: '01/01/2026' }, 'date_closed'],
    ['balance', { current_balance: null, unread: ['current_balance'] }, 'current_balance'],
    ['impossible date', { date_closed: '31/02/2026' }, 'date_closed'],
    ['unknown grid mark', { payment_history: history({ '2026-04': '03O', '2026-05': '030' }) }, 'payment_history'],
  ])('raises no flag on an unread %s and says so', (_, change, field) => {
    const r = runChecks(reportWith(loan(change)));
    expect(r.flags).toEqual([]);
    expect(r.unreadable).toEqual([{ account: 'T1', fields: [field] }]);
  });
});

it('gives an entry that is not theirs that one flag only', () =>
  expect(types({ payment_history: history({ '2026-04': '030' }) }, { notMine: ['T1'] })).toEqual(['not_your_loan']));

it('rejects a flag with no source or a value the report does not have (M2)', () => {
  const report = sample(1);
  const base = { account: 'A1', error_type: 'balance_after_closure', detection: 'auto' } as const;
  const e = { account: 'A1', field: 'current_balance', value: 38400 };
  expect(hasSource(report, { ...base, evidence: [e] })).toBe(true);
  expect(hasSource(report, { ...base, evidence: [] })).toBe(false);
  expect(hasSource(report, { ...base, evidence: [{ ...e, value: 38401 }] })).toBe(false);
  expect(hasSource(report, { ...base, evidence: [{ ...e, account: 'Z9' }] })).toBe(false);
  expect(hasSource(report, { ...base, evidence: [{ ...e, field: 'constructor' }] })).toBe(false);
});

it('orders flags most serious first', () => {
  const list = (['wrong_personal_details', 'duplicate_entry', 'closed_still_open', 'wrong_status', 'wrong_overdue_mark', 'not_your_loan'] as const)
    .map((error_type) => ({ error_type }));
  expect([...list].sort(bySeriousness)).toEqual([...list].reverse());
});

describe('enquiries', () => {
  const ask = (date: string, opened: string) =>
    enquiriesToAskAbout({
      ...reportWith(loan({ member_name: 'X BANK', date_opened: opened })),
      enquiries: [{ member_name: 'X BANK', date, purpose: null, amount: null }],
    }).length;
  it('asks when no account followed within 90 days', () => {
    expect(ask('01/03/2026', '30/05/2026')).toBe(0); // 90 days
    expect(ask('01/03/2026', '31/05/2026')).toBe(1); // 91 days
    expect(ask('01/03/2026', '28/02/2026')).toBe(1); // opened before the enquiry
  });
  it('looks back 12 months from the report date', () => {
    expect(ask('18/12/2025', '01/01/2020')).toBe(1);
    expect(ask('17/12/2025', '01/01/2020')).toBe(0);
  });
});
