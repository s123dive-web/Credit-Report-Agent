import { expect, test as base, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { KeyReport } from '../samples';

// Playwright runs these files in Node, where a JSON import needs an attribute the bundler rejects.
const answerKey = JSON.parse(readFileSync('sample-data/answer-key.json', 'utf8')) as { reports: KeyReport[] };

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
export { expect };

export async function fits(page: Page) {
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}
export async function shot(page: Page, name: string) {
  await fits(page);
  if (process.env.SCREENS) await page.screenshot({ path: `docs/screens/${name}.png`, fullPage: false });
}
export async function openSample(page: Page, id: number) {
  await page.goto('/#/samples');
  await page.locator('.picker button').nth(id - 1).click();
  await page.getByRole('button', { name: 'Yes, that looks right' }).click();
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
