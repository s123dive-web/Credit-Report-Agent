# Credit Report Dispute Agent

## Accuracy rules (these override convenience at every step)

- Verify before claiming. Never say a build, test or deploy passed unless you ran it and saw it pass.
- If you have not checked something, write "not verified" next to it.
- If something is missing or unclear, ask the owner. Do not invent facts, URLs, email addresses, legal rules or API details.
- Check the current official docs for every library, SDK and hosting feature before writing code against it.
- The legal facts in "Legal facts" below are the only regulatory claims the app may make. Do not add others.

If instructions conflict: safety items M1 to M14, then the exact check definitions and `sample-data/answer-key.json`, then the version split, then everything else. Still in conflict: stop and ask.

## Run mode

AUTO (owner's decision, 25 December 2026). Run phases 2 to 5 without stopping, `npm run verify` after each. Stop after phase 5; version 2 is not built.
Never push to `main`. Never weaken, skip or delete a test to get a pass. Never write a key to a file.

## What it does

A borrower in India uploads a CIBIL report PDF. The app reads it, checks every entry, asks one plain question at a time, drafts the dispute, and tracks the 30-day deadline up to the Rs 100-a-day claim. The borrower sends everything themselves. That is version 1; the escalation ladder, Ombudsman draft, recheck and reply reader are version 2 and are not built now.

## Architecture decisions

- React + Vite + TypeScript, mobile first (360 px). One small serverless API on Vercel in the same repo.
- All rule checks run in the browser on real values (`src/core/`). No AI in checks, routes, dates, money, questions or the glossary.
- AI is called only from the backend, with masked text, one account per call, never the personal, contact or employment sections. It may fill unread fields, raise `ask` items and word letters. It can never mark an entry wrong or remove a flag.
- `null` means the report shows a dash. A field the reader could not read is listed in `account.unread`; a check that needs it is skipped and reported, never guessed.
- Storage is the browser only. Cases in localStorage, a report in progress in sessionStorage, the token map in memory.
- TypeScript is held below 6.1 because typescript-eslint requires it.

Design choices made where the brief left room:
- An entry marked not the borrower's gets that one flag; other questions about it are dropped.
- Same-seriousness types: the closing-date problems (`balance_after_closure`, `closing_date_before_opening_date`) sort with "closed loans still open".
- A trailing account suffix means a dash and one or two digits.
- `Settled` and `Written-off` match inside longer wording too, such as "Post Write-off Settled" (owner approved).
- The upload line reads "We don't store your credit report. Its text is sent to an AI service with your personal details hidden." (owner approved; one report takes several calls, so "sent once" was not true).

## Folders

```
sample-data/        five made-up reports, answer key, generator (do not edit)
src/config.ts       product name, limits
src/core/           types, dates, clock, routes, engine, mask (no React, no network)
src/ui/             screens and components            (phase 2)
src/pdf/            positional reading, label parser  (phase 3)
src/i18n/           one strings and glossary file per language (phases 2 and 4)
api/                three fixed tasks and the provider adapter (phase 3)
tests/unit, tests/answer-key, tests/browser
scripts/            secret scan; sample letters, live check (later phases)
docs/screens/       360 px screenshots                (phase 2 on)
```

Data schema: `src/core/types.ts`. API (all POST, JSON, same origin): `/api/read-repair`, `/api/review`, `/api/write-letter`.
Screens: Home, Sample picker, Read check, Report cards, Questions, Result, Letter and Send, Tracker, plus the Agent strip on every screen once a report is loaded.

## Legal facts

- RBI circular RBI/2023-24/72, 26 October 2023: a complaint must be resolved within 30 calendar days of filing; the lender gets 21, the bureau the remaining 9.
- After 30 days the borrower is owed Rs 100 per calendar day of delay, payable within 5 working days of resolution. If wrongly denied, the borrower can go to the RBI Ombudsman.
- Not covered: how the score is calculated, or matters already before a court or forum.
- CIBIL's online dispute route accepts only reports from the past 60 days. CIBIL cannot change data without the lender confirming, so the lender letter is always produced.
- CIBIL channels: online portal, CIBILinfo@transunion.com, 1800 209 0209. An emailed complaint asks for name, date of birth, gender, contact details, ID proof, address and a description.
- Integrated Ombudsman Scheme, 2026: in force from 1 July 2026, covers banks, certain NBFCs and Credit Information Companies, free. Complain to the lender or bureau first and keep proof; not accepted before 30 days have passed. Online at https://cms.rbi.org.in. Say "do not wait, there is a time limit" with no figure.

Not verified, never state as fact: whether an emailed bureau complaint starts the clock; the dispute portal's exact URL; lenders' escalation levels or email addresses; today's CIBIL report layout; the Ombudsman time limit.

Every screen with a draft shows: "This tool drafts documents for you to review and send. It is not legal or financial advice."

## Requirements checklist and trace

Status: `core` means the logic is built and tested but not yet wired to a screen.

| Item | Phase | Proof | Status |
|---|---|---|---|
| M1 Mask before anything leaves the device | 1, 3 | `tests/unit/mask.test.ts`; browser test 9 (request bodies) | core |
| M2 Every flag tied to the report | 1 | `engine.test.ts` "rejects a flag with no source"; answer-key test | core |
| M3 Rules recheck the AI | 3 | unit: AI value absent from source is dropped; disagreement shows "Please check this" | open |
| M4 Nothing disputed without a yes | 2 | unit: case state machine; browser test 1 | open |
| M5 Letters say only what was confirmed | 2, 3 | unit: letter facts are a subset of fields and answers | open |
| M6 No disputing true entries | 2 | unit: a confirmed-correct item yields no letter | open |
| M7 Bad uploads handled kindly | 3 | browser test 5; unit per message | open |
| M8 Backend cannot be abused | 3 | API tests: origin, method, size, caps, fixed tasks, kill switch | open |
| M9 Report text is data | 3 | injection test | open |
| M10 Nothing sent without a tap | 2 | browser test 1: no request or mail link before the tap | open |
| M11 No secret in repo, client or logs | 1, 3 | `npm run scan:secrets`; API log test | repo and client done |
| M12 Never a blank screen | 2, 3 | browser tests 4 and 8; error boundary test | open |
| M13 Never trapped, no repeated work | 2 | browser test 7; unit: change of answer | open |
| M14 Only verified legal statements | 2, 4 | test: legal strings come from one reviewed list | open |
| M15 Verdict first | 2 | browser tests 1 and 2 | open |
| M16 Tap to explain, both languages | 4 | test: every term has an entry in both files; browser test 6 | open |
| M17 CIBIL only, and says so | 2, 3 | browser: Home text; unit: another bureau's text is declined | open |

Every item has a phase and a planned test. M18 to M20 are version 2.
