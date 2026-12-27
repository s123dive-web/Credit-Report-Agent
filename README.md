# Credit Report Dispute Agent

One wrong line in a credit report can get a home loan refused. This app finds those lines and helps the borrower get them fixed.

A borrower in India uploads a CIBIL report PDF. The app reads it, checks every entry, asks for a plain Yes or No on each finding, drafts the dispute letter, and tracks the 30-day deadline up to the Rs 100-a-day claim. It works in English and Hindi. The borrower reads and sends everything themselves.

This tool drafts documents for you to review and send. It is not legal or financial advice.

All data in `sample-data/` is made up. Screenshots at phone width are in [`docs/screens/`](docs/screens/). The video script is in [`docs/demo-script.md`](docs/demo-script.md). The slide deck for the AI Agent Hackathon 2026 is [`docs/AI-Agent-Hackathon-2026-Suresh-Solo.pptx`](docs/AI-Agent-Hackathon-2026-Suresh-Solo.pptx).

## Try it

```
npm ci
npm run dev        # http://localhost:5173, or: npm run build && npm start
```

Node 22.19 or a newer 22. "Try with a sample report" needs no key and no network. Uploads work without a key too, using the built-in rules only.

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
    Rules --> Ask[Yes or No on each finding]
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

## Put it online (GitHub Pages, free)

This is how the live site runs now. It needs no server, card, key or login, and it has **no live AI**: the rules, questions, letters and tracker all run in the browser, and letters use the standard wording.

1. Once only: in GitHub, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
2. Every push to `main` then runs all the tests and, only if they pass, puts that same build online.

The address is https://s123dive-web.github.io/Credit-Report-Agent/. If the first `deploy` job failed because Pages was off, turn it on and choose **Re-run failed jobs** in the Actions tab.

| Command | Build | AI |
|---|---|---|
| `npm run build:pages` | `dist-pages/`, for GitHub Pages | left out; nothing is sent |
| `npm run build:cloudflare` | `dist-cloudflare/`, for Cloudflare | on, free, no key |
| `npm run build` and `npm start` | `dist/` and `server/` | on, once a key is set |

## Turn the AI on for free (Cloudflare)

This runs the whole app with the AI on Cloudflare's **Workers Free** plan: the site, the three tasks and the AI models. It needs a Cloudflare account, but no card and no AI key.

1. Create an account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. Open **Workers & Pages**, choose **Create application**, then import a GitHub repository. Allow Cloudflare on this repository only, and pick it.
3. Keep the name `credit-report-agent`: it must match `wrangler.jsonc`, or the build fails. The live branch is `main`. Leave the build command empty and the deploy command as `npx wrangler deploy`, which also builds the site. Turn **Enable Preview builds** off.
4. Deploy. The address ends in `.workers.dev`. From then on, Cloudflare puts every change to `main` online by itself. The free plan has [3,000 build minutes a month](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/).
5. Open the address, upload `sample-data/sample-credit-report-1-*.pdf`, and open a letter. If it does not say "standard wording", the AI wrote it.

The owner ran these steps on 27 December 2026. The site is at https://credit-report-agent.s123-dive.workers.dev, and the five sample PDFs went through the real AI there (`tests/live/`, with that address as the base URL).

What to know:

- **It cannot run up a bill.** The free plan gives [10,000 "neurons" of AI a day](https://developers.cloudflare.com/workers-ai/platform/pricing/). Past that, Cloudflare refuses until midnight UTC, and the app carries on with its rules and standard letters. This holds as long as the account stays on the Free plan.
- **Models.** `gpt-oss-20b`, then `llama-3.3-70b-instruct-fp8-fast` if the first fails. Both are open models that Cloudflare runs. Cloudflare limits some models to its paid plan; if it ever does that to these, the app falls back to its rules, and `AI_MODEL` in the Worker's settings can name another.
- **Privacy.** Cloudflare says it [does not train on this text or keep it](https://developers.cloudflare.com/workers-ai/platform/data-usage/). The text is masked first, as below.
- **Settings**, all optional, as variables in the Worker's settings: `AI_ENABLED` (`false` switches the AI off), `AI_MODEL` (a model id starting `@cf/`) and `AI_DAILY_LIMIT`. They survive a new version.
- The daily counters are in a small Cloudflare database (a Durable Object). Every id in it is scrambled.
- Cloudflare does not wait for the tests in GitHub Actions. To keep a failing change off the site, protect `main` in GitHub (**Settings → Rules**): require a pull request and the `verify` check.
- The GitHub Pages site can stay online beside it, without the AI. Each address keeps its own tracker in the browser.

Why not another free service: Firebase App Hosting needs a billing card, Vercel's free plan is for [non-commercial personal use only](https://vercel.com/docs/v2/platform/fair-use-policy), and both would still need an AI key from somewhere else.

## Or turn it on with your own AI key (Firebase App Hosting)

Use this for a paid AI service such as Claude. The key needs a server to stay secret, which GitHub Pages does not have. The server is in this repository and its tests run on every push, so turning it on needs settings, not code. Firebase then serves the whole site at its own address.

Deployment is still from GitHub only. Firebase watches `main` and puts every change to it online by itself. There is no deploy command, no command-line login and no deploy key.

1. In the [Firebase console](https://console.firebase.google.com/), create a project. Sign in with the Google account that should own it.
2. Open **Hosting & Serverless → App Hosting** and choose **Upgrade project** or **Get started**. App Hosting needs the pay-as-you-go **Blaze** plan, so Firebase asks for a billing account. Set a budget alert in Google Cloud Billing; an alert warns you but does not stop spending.
3. Choose a region, then connect GitHub and allow the Firebase app on this repository only.
4. Set the root directory to `/`, the live branch to `main`, leave automatic rollouts on, and choose **Node.js 22**.
5. Choose **Finish and deploy**. The address is shown when the rollout ends. Samples and rules-only uploads work at once.
6. To turn on the AI, first create a secret named `AI_API_KEY` in [Secret Manager](https://console.cloud.google.com/security/secret-manager) and paste the key there.
7. In the App Hosting backend, open **Settings → Environment → Add new**. Add `AI_API_KEY` as type **Secret**, and the other names below as standard variables. Choose **Save and deploy**.
8. **Set a monthly spending limit with your AI provider.** The app has its own limits, but only that one is certain. For Claude it is on the [spend limits page](https://platform.claude.com/settings/spend-limits).

Firebase does not wait for the tests in GitHub Actions. To keep a failing change off the live site, protect `main` in GitHub (**Settings → Rules**): require a pull request and the `verify` check.

When the Firebase site is the live one, remove the `deploy` job from `.github/workflows/verify.yml`, so there are not two live sites.

`apphosting.yaml` runs a single server instance, so the daily AI limits are counted in one place. They reset when that instance restarts. For counts that last, create a Redis database at [Upstash](https://upstash.com/) and add its two values, the token as a secret.

| Name | Needed | Meaning |
|---|---|---|
| `AI_PROVIDER` | no | `anthropic` (the default), `openai`, `gemini` or `openai-compatible` |
| `AI_MODEL` | yes | The model id, from the provider's documentation |
| `AI_API_KEY` | yes | The secret key |
| `AI_BASE_URL` | only for `openai-compatible` | For example `https://host/v1`. Must be https |
| `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_API_KEY` | no | A second service, used when the first fails |
| `AI_ENABLED` | no | `false` switches the AI off for everyone after a new rollout |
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

On the GitHub Pages site nothing from the report leaves the browser. The points about the AI service and the server below apply only when the AI is turned on.

- The PDF and its password stay in the browser.
- Name, date of birth, address, PAN, Aadhaar, phone, email and account numbers are replaced with stand-ins before any text is sent. If the borrower's name cannot be read, nothing is sent.
- One entry is sent at a time. The personal, contact and employment sections are never sent.
- What the AI service does see: lender names, loan types, dates, amounts and payment marks.
- The server stores no report text. It logs only the task, a result code, the number of tries and the time taken. The hosting service keeps its own request logs, which include network addresses. The app's counters hold random ids and a scrambled form of the network address, for about two days.
- The browser keeps only what a sent dispute needs. A report being worked on is cleared when the tab closes. "Delete my data" removes everything.
- No accounts, cookies, analytics or outside scripts.

## Known limits

- CIBIL reports only. Scanned PDFs are not supported.
- The samples follow CIBIL's published guides from 2013 to 2017. A report downloaded today may look different; fields that cannot be found are shown as unread, never guessed.
- Letters are in English, in the Hindi version too. The AI's "please check this" notes are also in English.
- The tracker lives in one browser, unencrypted. Other sites under `s123dive-web.github.io` share that browser storage, so publish only trusted projects there.
- GitHub Pages cannot send the site's security headers. The page carries the ones it can; the block on other sites framing it is lost.
- A payment grid with any unclear mark is skipped whole.

## Not verified

- The live AI path, and each provider with a real key.
- Real phones and foldables, and Safari. Screen sizes are tested in Chromium only.
- The deployment on Firebase. The build steps were rehearsed in a clean copy, not on Google's servers.
- The layout of a CIBIL report downloaded today.
- The address of CIBIL's dispute portal, in `src/config.ts`. It came from a web search and was not opened.
- Whether an emailed complaint to CIBIL starts the 30-day clock. The app says so, and suggests the portal.
- The time limit for going to the RBI Ombudsman. The app gives no figure.
- The Hindi wording, which needs a fluent reader: `src/i18n/hi.ts` and `src/i18n/glossary.hi.ts`.

## Coming next (version 2)

- One "today" screen with a single next step.
- The lender's escalation steps and an Ombudsman draft.
- A recheck against a fresh report, and help reading the lender's reply.
