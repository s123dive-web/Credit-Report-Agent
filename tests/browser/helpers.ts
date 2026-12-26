import { expect, test as base, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import type { Report } from '../../src/core/types';
import type { KeyReport } from '../samples';

// Playwright runs these files in Node, where a JSON import needs an attribute the bundler rejects.
const answerKey = JSON.parse(readFileSync('sample-data/answer-key.json', 'utf8')) as { reports: KeyReport[] };

/** The path of one sample file. */
export const file = (id: number, type: 'pdf' | 'json') => `sample-data/${readdirSync('sample-data')
  .find((f) => f.startsWith(`sample-credit-report-${id}-`) && f.endsWith(`.${type}`))!}`;
export const sample = (id: number) => JSON.parse(readFileSync(file(id, 'json'), 'utf8')) as Report;

/** Every test also fails on a page error, a console error, or a request that leaves the site. */
export const test = base.extend<{ watch: void }>({
  watch: [async ({ page, baseURL }, run) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text());
    });
    page.on('request', (r) => {
      if (!r.url().startsWith(baseURL!) && !/^(blob|data):/.test(r.url())) problems.push(`left the site: ${r.url()}`);
    });
    await run();
    expect(problems).toEqual([]);
  }, { auto: true }],
});
export { expect, type Page };

export async function fits(page: Page) {
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}
export async function shot(page: Page, name: string) {
  await fits(page);
  if (process.env.SCREENS) await page.screenshot({ path: `docs/screens/${name}.png`, fullPage: false });
}
export async function openSample(page: Page, id: number) {
  await page.goto('./#/samples');
  await page.locator('.picker button').nth(id - 1).click();
  await expect(page.getByTestId('verdict')).toBeVisible();
}
/** The button that says the report is wrong, on one finding. */
export const wrong = (page: Page, key: string) => page.getByTestId(`ask-${key}`).locator('.pick.dispute');
export const right = (page: Page, key: string) => page.getByTestId(`ask-${key}`).locator('.pick.keep');
/** Says "the report is wrong" on every finding, one tap each, then opens the letters. */
export async function answerAll(page: Page) {
  const findings = page.locator('.finding');
  await expect(findings.first()).toBeVisible();
  for (let i = 0; i < await findings.count(); i++) {
    await findings.nth(i).locator('.pick.dispute').click();
    await expect(findings.nth(i)).toHaveAttribute('data-state', 'disputed');
  }
  // The next step is a letter. The list of results is one link away.
  await page.locator('.nextbar .primary').click();
  await expect(page).toHaveURL(/#\/(letter|result)/);
  await page.goto('./#/result');
}
export const keyFor = (id: number) => answerKey.reports.find((r) => r.report === id)!;
/** The confirmed errors on the result screen, as "account:type". */
export const results = async (page: Page) => (await page.locator('[data-testid^="result-"]').evaluateAll(
  (els) => els.map((e) => e.getAttribute('data-testid')!.slice(7)))).sort();
export const expected = (id: number) =>
  keyFor(id).expected_flags.map((f) => `${f.account ?? 'details'}:${f.error_type}`).sort();

/** Answers an uploaded report as its borrower would, from the answer key: there are no hints here. */
export async function answerFromKey(page: Page, id: number) {
  const key = keyFor(id);
  // The sample PDFs are read in full, so the report opens without a stop.
  await expect(page.getByTestId('verdict')).toBeVisible();
  const details = key.borrower_entered_details;
  if (details) {
    const card = page.getByTestId('card-details');
    await card.locator('summary').click();
    for (const [n, value] of [details.name, details.date_of_birth, details.address].entries()) {
      const row = card.locator('.details > div').nth(n);
      // A value the borrower would leave alone is not touched.
      if ((await row.locator('dd').allInnerTexts()).includes(value)) continue;
      await row.getByRole('button', { name: /^This is wrong/ }).click();
      await row.locator('input').fill(value);
    }
    await card.getByRole('button', { name: 'Write a letter to correct this' }).click();
    await expect(page.getByTestId('ask-details:wrong_personal_details')).toHaveAttribute('data-state', 'disputed');
  }
  for (const f of key.expected_flags.filter((x) => x.error_type === 'not_your_loan')) {
    const ref = `A${sample(id).accounts.findIndex((a) => a.ref === f.account) + 1}`;
    const card = page.getByTestId(`card-${ref}`);
    // Every entry can be marked as not theirs, whether something was found in it or not.
    if (!await card.locator('.finding').count()) await card.locator('summary').click();
    await card.getByRole('button', { name: 'Not my account' }).click();
    await expect(page.getByTestId(`ask-${ref}:not_your_loan`)).toHaveAttribute('data-state', 'disputed');
  }
  for (const e of await page.locator('.enquiries li').all()) await e.locator('[data-answer="no"]').click();
  await answerAll(page);
}
/** The parser numbers entries A1, A2…; the answer key uses the sample's own letters. */
export const asKey = (id: number, list: string[]) => list.map((x) =>
  x.replace(/^A(\d+)/, (_, n: string) => sample(id).accounts[Number(n) - 1]!.ref)).sort();

/** Marks every letter as sent, one after the other, until the tracker opens. */
export async function sendAll(page: Page) {
  while (await page.getByTestId('sent').count()) {
    const at = page.url();
    await page.getByTestId('sent').click();
    await page.waitForURL((u) => u.href !== at);
  }
}

/** Visits every screen of sample 2 and hands each to `check`. */
export async function tour(page: Page, check: (where: string) => Promise<void>) {
  await page.goto('/#/upload');
  await check('upload');
  await page.goto('/#/home');
  await check('home');
  await page.goto('/#/samples');
  await check('samples');
  await page.locator('.picker button').nth(1).click();
  await page.goto('/#/check');
  await check('read check');
  await page.locator('.dock .primary').click();
  await page.locator('details > summary').first().click();
  await check('report');
  // The borrower's own details, by place, so the tour works in either language.
  const details = page.getByTestId('card-details');
  await details.locator('summary').click();
  await details.locator('.edit button').first().click();
  await check('correcting a detail');
  await details.locator('.edit button').first().click();
  const findings = page.locator('.finding');
  for (let i = 0; i < await findings.count(); i++) await findings.nth(i).locator('.pick').first().click();
  await check('report, answered');
  await page.locator('.nextbar .primary').click();
  await page.goto('/#/result');
  await check('result');
  await page.locator('[data-testid^="result-"] button').first().click();
  await page.locator('details > summary').first().click();
  await check('letter');
  await sendAll(page);
  await page.locator('.jump button').last().click();
  await check('tracker');
  await page.locator('.nextstep .pick.dispute').click();
  await check('claim');
  await page.getByTestId('claimsent').click();
  await check('claim sent');
  await page.locator('.nextstep .pick.keep').first().click();
  await check('closed case');
  await page.locator('.agent li button').first().click();
  await check('agent log');
}
