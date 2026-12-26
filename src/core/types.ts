// The report schema, as defined by sample-data/*.json. `null` means the report shows a dash.

export interface Identification {
  type: string;
  number: string | null;
  issue_date: string | null;
  expiration_date: string | null;
}
export interface Personal {
  name: string | null;
  date_of_birth: string | null;
  gender: string | null;
  identification: Identification[];
}
export interface Address {
  address: string;
  category: string | null;
  status: string | null;
  date_reported: string | null;
}
export interface Contact {
  addresses: Address[];
  telephones: { type: string | null; number: string }[];
  emails: string[];
}
export interface Employment {
  account_type: string | null;
  date_reported: string | null;
  occupation: string | null;
  income: string | number | null;
  frequency: string | null;
  income_indicator: string | null;
}
export interface Account {
  /** Our own label for the entry (A1, A2...). Not a field of a real report. */
  ref: string;
  member_name: string | null;
  account_type: string | null;
  account_number: string | null;
  ownership: string | null;
  date_opened: string | null;
  date_of_last_payment: string | null;
  date_closed: string | null;
  date_reported_and_certified: string | null;
  credit_limit: number | null;
  sanctioned_amount: number | null;
  current_balance: number | null;
  cash_limit: number | null;
  amount_overdue: number | null;
  rate_of_interest: string | null;
  repayment_tenure: number | null;
  emi_amount: number | null;
  payment_frequency: string | null;
  actual_payment_amount: number | null;
  value_of_collateral: number | null;
  type_of_collateral: string | null;
  suit_filed_wilful_default: string | null;
  credit_facility_status: string | null;
  written_off_amount_total: number | null;
  written_off_amount_principal: number | null;
  settlement_amount: number | null;
  payment_start_date: string | null;
  payment_end_date: string | null;
  /** Keyed YYYY-MM: '000', days late, 'XXX', or STD / SMA / SUB / DBT / LSS. */
  payment_history: Record<string, string>;
  /**
   * Fields the reader could not read. Their value is null, but null here means "unknown",
   * not "the report shows a dash". Checks that need an unread field are not run.
   */
  unread?: AccountField[];
}
export type AccountField = Exclude<keyof Account, 'ref' | 'unread'>;

export interface Enquiry {
  member_name: string | null;
  date: string | null;
  purpose: string | null;
  amount: number | null;
}
export interface Report {
  report_date: string | null;
  control_number: string | null;
  score: number | null;
  personal: Personal;
  contact: Contact;
  employment: Employment;
  accounts: Account[];
  enquiries: Enquiry[];
}

export type ErrorType =
  | 'balance_after_closure'
  | 'late_mark_after_closure'
  | 'closing_date_before_opening_date'
  | 'duplicate_entry'
  | 'wrong_personal_details'
  | 'closed_still_open'
  | 'late_update_after_repayment'
  | 'wrong_overdue_mark'
  | 'wrong_status'
  | 'not_your_loan';

export type Detection = 'auto' | 'ask';

/** One field a flag rests on, with the value exactly as the report has it. */
export interface Evidence {
  /** The entry it came from, or null for the personal and contact sections. */
  account: string | null;
  /** Path inside that entry (or inside the report), such as `payment_history.2026-06`. */
  field: string;
  value: string | number | null;
}
export interface Flag {
  account: string | null;
  error_type: ErrorType;
  detection: Detection;
  evidence: Evidence[];
}

/** What only the borrower can tell us. */
export interface BorrowerInput {
  /** Only the details the borrower said are wrong, as they should read. */
  corrections?: { name?: string; date_of_birth?: string; address?: string };
  /** Entries the borrower tapped as not theirs. */
  notMine?: string[];
}
