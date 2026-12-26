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
/** Gives the sample borrower's answers, as the hint on each question says. */
export async function answerAll(page: Page) {
  await page.getByRole('button', { name: /^Answer \d+ question/ }).click();
  for (let i = 0; i < 20 && !page.url().includes('#/result'); i++) {
    const url = page.url();
    if (url.endsWith('/details')) {
      const wrong = await page.getByText('answer is: Something is wrong').isVisible();
      await page.getByRole('button', { name: wrong ? 'Something is wrong' : 'Yes, all correct', exact: true }).click();
      if (wrong) await page.getByRole('button', { name: 'Next' }).click();
    } else if (url.endsWith('/yours')) {
      await page.locator('.dock .primary').click();
    } else {
      const hint = await page.locator('.demo').innerText();
      await page.locator('.dock .answer').nth(/: Yes/.test(hint) ? 0 : 1).click();
    }
    await expect(page).not.toHaveURL(url);
  }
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
  await page.getByRole('button', { name: 'Yes, that looks right' }).click();
  await page.getByRole('button', { name: /^Answer \d+ question/ }).click();
  for (let i = 0; i < 20 && !page.url().includes('#/result'); i++) {
    const url = page.url();
    await expect(page.locator('.demo')).toHaveCount(0);
    if (url.endsWith('/details')) {
      const right = key.borrower_entered_details;
      if (!right) await page.getByRole('button', { name: 'Yes, all correct' }).click();
      else {
        await page.getByRole('button', { name: 'Something is wrong' }).click();
        for (const [n, value] of [right.name, right.date_of_birth, right.address].entries()) {
          await page.locator('.details > div').nth(n).getByRole('button', { name: 'Something is wrong' }).click();
          await page.locator('.details > div').nth(n).locator('input').fill(value);
        }
        await page.getByRole('button', { name: 'Next' }).click();
      }
    } else if (url.endsWith('/yours')) {
      for (const f of key.expected_flags.filter((x) => x.error_type === 'not_your_loan')) {
        const n = sample(id).accounts.findIndex((a) => a.ref === f.account);
        await page.locator('.choices button').nth(n).click();
      }
      await page.locator('.dock .primary').click();
    } else {
      const no = /wrong_overdue_mark|enquiry/.test(url);
      await page.locator('.dock .answer').nth(no ? 1 : 0).click();
    }
    await expect(page).not.toHaveURL(url);
  }
}
/** The parser numbers entries A1, A2…; the answer key uses the sample's own letters. */
export const asKey = (id: number, list: string[]) => list.map((x) =>
  x.replace(/^A(\d+)/, (_, n: string) => sample(id).accounts[Number(n) - 1]!.ref)).sort();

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
  await page.locator('.dock .primary').click();
  for (let i = 0; i < 10 && !page.url().includes('#/result'); i++) {
    await check(`question ${i + 1}`);
    const url = page.url();
    // The demo answers for sample 2, by place, so the tour works in either language.
    if (url.endsWith('/details')) {
      await page.locator('.dock .answer').nth(1).click();
      await page.locator('.details button.plain').first().click();
      await check('correcting a detail');
      await page.locator('.dock .plain').click();
    }
    if (url.endsWith('/yours')) await page.locator('.dock .primary').click();
    else await page.locator('.dock .answer').nth(url.includes('wrong_overdue_mark') ? 1 : 0).click();
    await expect(page).not.toHaveURL(url);
  }
  await check('result');
  await page.locator('[data-testid^="result-"] button').first().click();
  await page.locator('details > summary').first().click();
  await check('letter');
  await page.getByTestId('sent').click();
  await page.locator('.jump button').last().click();
  await check('tracker');
  await page.locator('.agent li button').first().click();
  await check('agent log');
}
