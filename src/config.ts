/** The one place the product name lives. */
export const APP_NAME = 'Credit Report Dispute Agent';

/** CIBIL's online dispute route accepts only reports from the past 60 days (C3). */
export const REPORT_MAX_AGE_DAYS = 60;
/** RBI circular RBI/2023-24/72: 21 days for the lender, 30 in all, then Rs 100 a day (C3). */
export const LENDER_DAYS = 21;
export const RESOLUTION_DAYS = 30;
export const COMPENSATION_PER_DAY = 100;

/** Bureau contact channels listed on its own site (C3). */
export const BUREAU_NAME = 'TransUnion CIBIL';
export const BUREAU_EMAIL = 'CIBILinfo@transunion.com';
export const BUREAU_PHONE = '1800 209 0209';
// TODO verify: found in a web search of cibil.com, not opened and checked by hand.
export const BUREAU_PORTAL_URL = 'https://www.cibil.com/consumer-dispute-resolution';
export const OMBUDSMAN_URL = 'https://cms.rbi.org.in';

/** Longer mail links are cut by some mail apps, so they fall back to a short body. */
export const MAX_MAIL_LINK = 1900;

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_PAGES = 60;
