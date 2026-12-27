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

A borrower in India uploads a CIBIL report PDF. The app reads it, checks every entry, asks for a plain Yes or No on each finding, drafts the dispute, and tracks the 30-day deadline up to the Rs 100-a-day claim. The borrower sends everything themselves. That is version 1; the escalation ladder, Ombudsman draft, recheck and reply reader are version 2 and are not built now.

## Architecture decisions

- React + Vite + TypeScript, mobile first (360 px). Three builds from one codebase (owner's decision, 26 December 2026):
  - Live now: GitHub Pages, free, no login, no AI (`npm run build:pages`, mode `pages`, `src/ai/switch.ts`). Nothing from the report leaves the browser, and the privacy lines say so.
  - Live since 27 December 2026 at https://credit-report-agent.s123-dive.workers.dev: the same app with the AI on Cloudflare Workers' Free plan, chosen on 26 December 2026 when the owner asked for a free service (`npm run build:cloudflare`, `wrangler.jsonc`, `cloudflare/`). Cloudflare's own models, so no key and no card; when the day's free allowance is used up the app goes on with rules and standard letters.
  - Later, with a paid AI key: the same app served by a small Node server (`server/`) on Firebase App Hosting. Keep it working and tested; turning it on should need settings, not code.
- Deployment is from GitHub only: `verify.yml` publishes each push to `main` to GitHub Pages after the tests pass, and Cloudflare builds `main` by itself. Do not deploy from a command line.
- All rule checks run in the browser on real values (`src/core/`). No AI in checks, routes, dates, money, questions or the glossary.
- AI is called only from the backend, with masked text, one account per call, never the personal, contact or employment sections. It may fill unread fields, raise `ask` items and word letters. It can never mark an entry wrong or remove a flag.
- `null` means the report shows a dash. A field the reader could not read is listed in `account.unread`; a check that needs it is skipped and reported, never guessed.
- Storage is the browser only. Cases in localStorage, a report in progress in sessionStorage, the token map in memory.
- `api/` and the `src/core/` files it imports run unbundled in Node: relative imports there end in `.js`.
- TypeScript is held below 6.1 because typescript-eslint requires it.

Design choices made where the brief left room:
- An entry marked not the borrower's gets that one flag; other findings about it are dropped. "Yes, it is mine" runs the other checks again.
- Same-seriousness types: the closing-date problems (`balance_after_closure`, `closing_date_before_opening_date`) sort with "closed loans still open".
- A trailing account suffix means a dash and one or two digits.
- `Settled` and `Written-off` match inside longer wording too, such as "Post Write-off Settled" (owner approved).
- "Try with a sample report" opens sample 1; "See all 5 sample reports" lists them. "Upload my report" opens the file picker on the spot, with the privacy line beside it (owner asked for fewer clicks, 26 December 2026).
- An upload opens on the report when every entry was read in full, with a line saying what was read and a link to correct it. It stops at the read check only when a field was unread or filled by the AI, or no entry was found (`readsClean`).
- The next step on the report is one bar under the headline that sticks to the top of the screen, never the bottom (owner's request, 26 December 2026). It says how many findings are answered, then "Confirm N more" with "Skip to my letter", then turns solid with "Read and send my letter", which opens the letter itself. It keeps its height, so an answer moves nothing. The list of results is a link on the letter page, and comes first only when an unknown enquiry was marked.
- "Use the sample borrower's answers" is a demo shortcut, sample reports only. It answers only on a tap, and each answer can be changed.
- Dashboard figures (`src/core/stats.ts`) are sums of what the report shows. The score is shown as reported, with no range, rating or estimate.
- Findings are answered on the report itself, one tap each (owner's request, 26 December 2026). Each card holds the question, the report's own fields, and two buttons that say what they do ("I write a letter" / "No letter"). The chosen one stays marked, the other changes it, and no card moves. There are no question screens; `#/question/<key>` opens the report at that finding.
- Nothing is disputed without a yes (M4). With two or more findings the report itself contradicts (`detection: auto`), one button says yes to all of those. Findings that depend on what the borrower remembers (`ask`) are never in it: a letter must not say "I repaid this" unless they said so about that entry.
- Several late months: one tap says all are wrong, "Only some months are wrong" lets them be picked.
- Personal details, "Not my account" and unknown enquiries are optional and never block the letters. Untouched means nothing is disputed.
- One dark panel per screen says the main thing (report verdict, letters to send, next step in the tracker) and holds the one main action. On the report and the letter that action is in the top bar.
- The report shows entries that need a look as cards, each with its reason, and entries that look fine as one short row each. Tap either to see its fields.
- The letter page uses the same top bar, one step at a time: "Now email this letter", then, once the mail app was opened, "Did you send it?". The strong button is always the next one, and "Yes, I sent it" says it starts the 30-day count (owner's request, 26 December 2026). Opening the mail app never counts as sending; "I already sent it" is there from the start. It uses today's date (another day can be chosen) and opens the next unsent letter; the tracker comes after the last. A letter too long for a mail link is copied by the same tap.
- The screen after a letter is marked as sent says so, with its end date and "Undo" (`SentNote`). When nothing is left to send, the tracker's panel says to wait, until when, and offers the dates for the calendar. Its title then reads "You are done for now" and all five steps in the strip are ticked, until a date passes and there is a step again (owner's request, 27 December 2026).
- The tracker has one next step at a time, chosen by plain rules in `src/core/nextstep.ts`: a dispute whose time is up, a claim to send, a letter to send, a claim for a late fix (can be skipped), waiting, or done. The dispute on show comes first. No claim is shown before the borrower taps "Not yet", or for a late fix.
- "Has it been fixed?" is answered in the top panel. "Yes" closes the dispute as fixed today; the date can be corrected, and "Reopen this case" undoes it, with an edited claim kept until the page is left. "Not yet" opens the claim, which has the same bar as a letter. "Yes, I sent it" keeps the text as sent (`claimedOn`), offers "Undo", and moves to the next dispute.
- One dispute is open below the panel: the one chosen, else the one the next step is about. The list to pick from appears only with two or more disputes.
- The mail button works with an empty address, because the borrower may add it in the mail app. A mistyped address is caught.
- Home shows a real finding from sample 2 that can be answered on the spot, and four problems that each open the matching sample. A band on top of that card says "Example, not your report" before the lender's name.
- One layout for every screen: phones first, more columns from 40rem and 60rem, nothing pinned when the screen is short. The step strip is pinned from 40rem up only, and not on the report, where the next step is. No inline styles (the security policy blocks them), so charts are SVG.
- The upload line reads "We don't store your credit report. Its text is sent to an AI service with your personal details hidden." (owner approved; one report takes several calls, so "sent once" was not true). The GitHub Pages build says "Your credit report stays in this browser. This app does not send it anywhere."

## Folders

```
sample-data/        five made-up reports, answer key, generator (do not edit)
src/config.ts       product name, limits, bureau contacts
src/core/           types, dates, clock, routes, engine, dashboard figures, mask, letters, AI rechecks (no React, no network)
src/pdf/            positional reading and the label parser
src/ai/             the browser's calls to our own backend
src/ui/             screens and components
src/store/          localStorage and sessionStorage
src/i18n/           strings and glossary, one file per language
src/data/           sample mode; AI wording for sample letters once the owner has run the script
api/                three fixed tasks; api/_lib holds prompts, checks, limits and the provider adapter
tests/              unit, answer-key, browser, pages (the GitHub Pages build), cloudflare (in Cloudflare's local runtime); live needs the owner's key
cloudflare/         the AI version on Cloudflare: the Worker, its free AI models, the daily counters
server/             web server for the AI version with a paid key: built site, security headers, the three tasks
scripts/            secret scan, sample letters
docs/               screenshots, demo script
```

Data schema: `src/core/types.ts`. API (all POST, JSON, same origin): `/api/read-repair`, `/api/review`, `/api/write-letter`.
Screens: Home, Sample picker, Upload, Read check, Report (the dashboard), Result, Letter and Send, Tracker, plus the Agent strip on every screen once a report is loaded.

## UI/UX rules (reusable: copy this section into any new project)

The owner's standing rules, each learned from feedback and shipped here. Follow them from the first screen, without being asked. Safety, legal and privacy rules win over them. "Design choices" above says how this app applies them.

**Next step**
- One main message and one main action per screen, clear within five seconds.
- The next step is at the top, never the bottom: visible before scrolling, and pinned while scrolling. Pin one bar at a time, and keep its height when its words change.
- The bar says how far they are ("1 of 3 answered"), the next action, and a quieter way to skip. It turns solid when everything is done.
- The strong button is always the next thing to do. When the step changes, the strong style moves to the next button.
- After each action: say what happened, say what comes next, offer Undo, and move on by itself.
- No dead ends. First visit, in progress, just done, waiting, overdue, failed and finished each have a message and an action. Write these states out before building.
- Most urgent first: overdue, then ready to do, then waiting, then done. Decide it with plain rules in one place in the code, tested for every state.
- Never say "wait until" a date that is today or past. Remove a "done" message once the person has moved on.

**Fewer taps**
- One tap per decision, in place: question, evidence and answers in one card. No screen per question.
- The chosen answer stays marked and the other button changes it. No "Are you sure?" for what can be undone.
- One button for all the clear cases, never for those that depend on what only the person knows. For long lists, tap only the exceptions. Optional questions never block.
- Skip a confirmation screen when nothing is uncertain: show what was understood, with a link to correct it.
- Open the file picker or mail app straight from its button. Fill in sensible defaults, such as today, that can be changed.
- Never assume to save a tap: consent, sending, paying and permanent deletion need the person's own tap. Opening the mail app is not sending.

**Words**
- Buttons say what happens: "Read and send my letter", not "Continue" or "I've sent it". Add a short second line when the result is not obvious.
- Short, plain sentences with exact numbers and dates, and correct singular and plural. A tap explains any unavoidable term.
- An error says what happened and what to do, beside its cause. Promise nothing the app cannot do.
- Put the privacy line next to the button it is about, and keep it true for each version of the app.
- Every string in every language, with the layout tested in each.

**Landing page**
- Headline with the problem and the result, one line of explanation, then two buttons: try an example, or use my own. No sign-up to try it.
- Show a working example that can be answered on the spot. Label it as an example above its content, not underneath.

**Results and dashboards**
- The verdict in words first, figures second. Real data only: no invented scores, ratings or estimates.
- What needs attention gets a full card with the reason; what is fine gets one short row. Tap either for details.
- One item open at a time; show a list to choose from only when there are two or more. Fold away rare actions such as export and delete.

**Look**
- A few colours with fixed meanings, and named values for colour, spacing and corners. Never colour alone: add an icon or a word.
- One dark or solid panel per screen, for the main message.
- No large empty blocks: at most 64 px from the last item of a section to its edge, at every width. Side-by-side columns start at the same top line, so an answer opens below and moves nothing.
- Nothing jumps when answering. Motion is short and respects reduced motion. Never fade a button's background while its text colour changes.
- Take ideas from good apps in the same field; do not copy their design, words or brand.

**Every screen and everyone**
- Design at 360 px first and add columns only when there is room. Test small phone, phone, phone on its side, foldable closed and open (also at about 980 px wide, where the desktop layout begins), tablet both ways, laptop, desktop and large monitor.
- No sideways scroll, no cut-off words, no number split across lines. Pin nothing on a short screen. Unfolding or turning keeps answers and place.
- Buttons and links at least 48 px high, body text 16 px, helper text 14 px. Only chart and step labels may be 12 px.
- WCAG 2.2 AA checked by a tool on every screen and language. Works by keyboard alone, and at twice the text size. A new screen opens at its top with focus on its heading.

**When things go wrong**
- Never a blank screen. Refresh and Back keep the place and the answers, including Back to the first page.
- Slow work shows progress and can be cancelled. If an outside service fails, the main path still works.
- A double tap counts once. Undo restores exactly what was there, including edited text. Data saved by an older version still opens.

**How to work**
- Walk the whole path as a new user on a phone first, and count the taps. When one page is criticised, check every page for the same problem.
- Photograph every state on a phone, a foldable and a laptop, in each language, and look at the pictures before calling it done. After publishing, walk the live site.
- Test the behaviour, not only the look: taps per decision, next step visible, nothing moves, each state's message.
- Say plainly what was not checked. An emulated size is not a real phone.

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

Status `done` means the named tests passed in `npm run verify`. The GitHub Pages build is proved by `tests/pages/pages.spec.ts`, the Cloudflare one by `tests/cloudflare/cloudflare.spec.ts` and `cloudflare.test.ts`, with a stand-in for the AI. Browser tests are in `tests/browser/`, by number or title; unit tests in `tests/unit/`.

| Item | Proof | Status |
|---|---|---|
| M1 Mask before anything leaves the device | `mask.test.ts`; `ai-client.test.ts` "holds nothing personal"; browser 9 | done |
| M2 Every flag tied to the report | `engine.test.ts` "rejects a flag with no source"; answer-key test | done |
| M3 Rules recheck the AI | `api.test.ts` "what each task keeps"; `ai-client.test.ts` "repairing a field", "the review can only ask" | done |
| M4 Nothing disputed without a yes | `flow-letters.test.ts`; `stats.test.ts` "demo answers"; browser 1, "the demo shortcut", "one tap settles a finding", "one button confirms everything the report itself contradicts", "does not answer for another" | done |
| M5 Letters say only what was confirmed | `flow-letters.test.ts`; `api.test.ts` "refuses invented facts, law, blame and proof" | done |
| M6 No disputing true entries | `flow-letters.test.ts` "closes a confirmed-correct entry" | done |
| M7 Bad uploads handled kindly | `pdf.test.ts`; browser 5, "a locked PDF", 2 (sample 5) | done |
| M8 Backend cannot be abused | `api.test.ts` "the backend cannot be abused", "daily limits"; `server.test.ts` | done |
| M9 Report text is data | `pdf.test.ts` "is not steered by text written for an AI"; `api.test.ts` "sends the prompt from the server" | done |
| M10 Nothing sent without a tap | browser 1; the `watch` fixture fails any test that leaves the site | done |
| M11 No secret in repo, client or logs | `npm run scan:secrets`; `api.test.ts` "logs codes and counts only" | done |
| M12 Never a blank screen | browser 4, 8, "a crash shows a plain screen", "the page says it is loading" | done |
| M13 Never trapped, no repeated work | browser 7, "a slow AI service"; `recovery.spec.ts` | done |
| M14 Only verified legal statements | `strings.test.ts` reviewed list | done |
| M15 Verdict first | browser 1, 2 | done |
| M16 Tap to explain, both languages | `strings.test.ts`; browser "M16" | done |
| M17 CIBIL only, and says so | browser 1, 5; `pdf.test.ts` | done |

Screen sizes are proved by `tests/browser/devices.spec.ts` (12 sizes, Chromium only). Safari and real devices are not verified.

The live AI path on Cloudflare was run on 27 December 2026 with the five sample PDFs; the real replies that were wrong are now tests in `api.test.ts`. A real borrower's report and the paid-key path are not verified.

M18 to M20 are version 2.
