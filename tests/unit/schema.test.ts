import { expect, it } from 'vitest';
import type { Account } from '../../src/core/types';
import { samples } from '../samples';

// Typed as a full Record, so the compiler fails here if types.ts gains or loses a field.
const FIELDS: Record<keyof Required<Account>, true> = {
  ref: true, member_name: true, account_type: true, account_number: true, ownership: true, date_opened: true,
  date_of_last_payment: true, date_closed: true, date_reported_and_certified: true, credit_limit: true,
  sanctioned_amount: true, current_balance: true, cash_limit: true, amount_overdue: true, rate_of_interest: true,
  repayment_tenure: true, emi_amount: true, payment_frequency: true, actual_payment_amount: true,
  value_of_collateral: true, type_of_collateral: true, suit_filed_wilful_default: true, credit_facility_status: true,
  written_off_amount_total: true, written_off_amount_principal: true, settlement_amount: true,
  payment_start_date: true, payment_end_date: true, payment_history: true, unread: true,
};
it('the account type matches the sample JSON field for field', () => {
  const want = Object.keys(FIELDS).filter((f) => f !== 'unread').sort();
  for (const s of samples) for (const a of s.accounts) expect(Object.keys(a).sort()).toEqual(want);
});
