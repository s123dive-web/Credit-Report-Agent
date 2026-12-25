# Credit Report Dispute Agent

Reads a CIBIL credit report, flags entries that look wrong, asks the borrower to confirm, drafts the dispute and tracks the 30-day deadline.

**Status: phase 1 of 5.** The rule engine, dates, 30-day clock, routing and masking are built and tested. There are no screens yet.

All data in `sample-data/` is made up.

```
npm ci
npm run verify   # types, lint, tests, build, secret scan, browser test
```

This tool drafts documents for you to review and send. It is not legal or financial advice.
