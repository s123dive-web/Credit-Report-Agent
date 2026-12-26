# Credit Report Dispute Agent

One wrong line in a credit report can get a home loan refused. This app finds those lines and helps the borrower get them fixed.

A borrower in India uploads a CIBIL report PDF. The app reads it, checks every entry, asks one plain question at a time, drafts the dispute letter, and tracks the 30-day deadline up to the Rs 100-a-day claim. It works in English and Hindi. The borrower reads and sends everything themselves.

This tool drafts documents for you to review and send. It is not legal or financial advice.

All data in `sample-data/` is made up. Screenshots at phone width are in [`docs/screens/`](docs/screens/). The video script is in [`docs/demo-script.md`](docs/demo-script.md).

## Try it

```
npm ci
npm run dev        # http://localhost:5173
```

Node 22.12 or newer. "Try with a sample report" needs no key and no network. Uploads work without a key too, using the built-in rules only.

```
npm run verify     # types, lint, tests, build, secret scan, browser tests
```

The browser tests need Chromium once: `npx playwright install chromium`.

## How it works

```mermaid
flowchart LR
  subgraph Browser["Borrower's browser"]
    PDF[Report PDF] --> Read[Label parser]
    Read --> Rules[Rule engine]
    Rules --> Ask[One question at a time]
    Ask --> Letter[Letter]
    Letter --> Track[30-day tracker]
    Read --> Mask[Masking]
    Ask --> Mask
  end
  subgraph Server["Three fixed tasks"]
    API[Checks, limits, prompts]
  end
  Mask -- "one masked entry" --> API
  API --> AI[AI service]
  API -- "checked reply" --> Rules
  Letter -- "borrower taps Send" --> Out[Lender or CIBIL]
```

Plain code decides everything that matters: which entries look wrong, dates, money, deadlines, and where to send the dispute. The AI has three jobs:

| Task | What it may do | What code checks afterwards |
|---|---|---|
| `read-repair` | Fill a field the parser could not find | The value must be printed in that entry |
| `review` | Point out something odd, as a "please check this" | It cannot mark an entry wrong or remove a flag |
| `write-letter` | Word two paragraphs of a letter | No date, number, law, blame or proof that was not given to it |

If the AI is slow, down, switched off or wrong, the app carries on with its rules and template letters, and says so.

## Put it online (Vercel)

1. Merge the working branch into `main`, or choose that branch as the production branch in the project's Git settings.
2. In Vercel, choose **Add New → Project** and import this repository. The settings come from `vercel.json`.
3. Press **Deploy**. The link now works in sample mode and with rules-only uploads.
4. To turn on the AI, open **Settings → Environment Variables** and add the names below. Mark the key as sensitive.
5. Add **Upstash for Redis** from the Vercel Marketplace and connect it to the project. It adds its own variables. Without it, the daily limits reset whenever a server instance restarts.
6. Redeploy. Changed settings only reach a new deployment.
7. **Set a monthly spending limit with your AI provider.** The app has its own limits, but only that one is certain. For Claude it is on the [spend limits page](https://platform.claude.com/settings/spend-limits).

| Name | Needed | Meaning |
|---|---|---|
| `AI_PROVIDER` | no | `anthropic` (the default), `openai`, `gemini` or `openai-compatible` |
| `AI_MODEL` | yes | The model id, from the provider's documentation |
| `AI_API_KEY` | yes | The secret key |
| `AI_BASE_URL` | only for `openai-compatible` | For example `https://host/v1`. Must be https |
| `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_API_KEY` | no | A second service, used when the first fails |
| `AI_ENABLED` | no | `false` switches the AI off for everyone after a redeploy |
| `AI_DAILY_LIMIT` | no | AI calls a day for the whole site. 3000 if not set |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | no | Lasting counters. `KV_REST_API_URL` and `KV_REST_API_TOKEN` work too |

Never put a key in a file, an issue or a chat.

### AI providers

| `AI_PROVIDER` | Where to get a key | Set | Run with a real key |
|---|---|---|---|
| `anthropic` | [Claude Console](https://platform.claude.com/settings/keys) | `AI_PROVIDER`, `AI_MODEL` (such as `claude-opus-5-6`), `AI_API_KEY` | not verified |
| `openai` | [OpenAI dashboard](https://platform.openai.com/api-keys) | the same three | not verified |
| `gemini` | [Google AI Studio](https://ai.google.dev/gemini-api/docs/api-key) | the same three | not verified |
| `openai-compatible` | that service | the same three and `AI_BASE_URL` | not verified |

All four are tested against stand-in replies in each provider's format. `claude-opus-5-6` needs an account that allows 30-day data retention.

### Check it with your own key

Type the key into your own terminal, so it is not saved in a file or in the shell's history:

```
read -rs AI_API_KEY && export AI_API_KEY
export AI_MODEL=claude-opus-5-6

npm run verify:live       # five sample PDFs through the real AI, compared with the answer key
npm run letters:samples   # AI wording for the sample letters; read it, then commit it
```

Both cost a small amount of AI usage.

## Privacy

- The PDF and its password stay in the browser.
- Name, date of birth, address, PAN, Aadhaar, phone, email and account numbers are replaced with stand-ins before any text is sent. If the borrower's name cannot be read, nothing is sent.
- One entry is sent at a time. The personal, contact and employment sections are never sent.
- What the AI service does see: lender names, loan types, dates, amounts and payment marks.
- The server stores no report text. It logs only the task, a result code, the number of tries and the time taken. Its counters hold random ids and a scrambled form of the network address, for two days.
- The browser keeps only what a sent dispute needs. A report being worked on is cleared when the tab closes. "Delete my data" removes everything.
- No accounts, cookies, analytics or outside scripts.

## Known limits

- CIBIL reports only. Scanned PDFs are not supported.
- The samples follow CIBIL's published guides from 2013 to 2017. A report downloaded today may look different; fields that cannot be found are shown as unread, never guessed.
- Letters are in English, in the Hindi version too. The AI's "please check this" notes are also in English.
- The tracker lives in one browser, unencrypted.
- A payment grid with any unclear mark is skipped whole.

## Not verified

- The live AI path, and each provider with a real key.
- The deployed link on a phone.
- The layout of a CIBIL report downloaded today.
- The address of CIBIL's dispute portal, in `src/config.ts`. It came from a web search and was not opened.
- Whether an emailed complaint to CIBIL starts the 30-day clock. The app says so, and suggests the portal.
- The time limit for going to the RBI Ombudsman. The app gives no figure.
- The Hindi wording, which needs a fluent reader: `src/i18n/hi.ts` and `src/i18n/glossary.hi.ts`.

## Coming next (version 2)

- One "today" screen with a single next step.
- The lender's escalation steps and an Ombudsman draft.
- A recheck against a fresh report, and help reading the lender's reply.
