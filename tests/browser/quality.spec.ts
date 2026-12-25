import AxeBuilder from '@axe-core/playwright';
import { answerAll, answerFromKey, expect, file, fits, openSample, shot, test, type Page } from './helpers';

async function clean(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}
/** Visits every screen of sample 2 and hands each to `check`. */
async function tour(page: Page, check: (where: string) => Promise<void>) {
  await page.goto('/#/upload');
  await check('upload');
  await page.goto('/#/home');
  await check('home');
  await page.goto('/#/samples');
  await check('samples');
  await page.locator('.picker button').nth(1).click();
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

for (const lang of ['en', 'hi'] as const) {
  test(`accessibility rules hold on every screen (${lang})`, async ({ page }) => {
    await page.goto('/');
    if (lang === 'hi') await page.getByRole('button', { name: 'हिन्दी' }).click();
    await tour(page, async (where) => {
      await clean(page, where);
      await fits(page);
      expect(await page.locator('body').innerText(), where).not.toMatch(/\{\w+\}|undefined|NaN/);
    });
  });
}

test('text at twice the size still fits a 360 px screen', async ({ page }) => {
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%';
    // Phones differ in how wide their system font is, so this uses a wide one where it is installed.
    document.body.style.fontFamily = 'Verdana, "DejaVu Sans", sans-serif';
  }));
  await tour(page, async (where) => {
    const wide = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) =>
      e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.strip12') && getComputedStyle(e).position !== 'absolute')
      .map((e) => `${e.tagName}.${e.className}`).slice(0, 3));
    expect(wide, where).toEqual([]);
    await fits(page);
  });
});

test('M16. a term that is a value can be tapped, in both languages', async ({ page }) => {
  await openSample(page, 2);
  const card = page.getByTestId('card-B3');
  await card.locator('summary').click();
  await card.getByRole('button', { name: /Settled/ }).click();
  await expect(page.getByRole('dialog')).toContainText('accepted less than the full amount');
  await shot(page, '17-explain');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await card.locator('td .term').first().click();
  await expect(page.getByRole('dialog')).toContainText(/[ऀ-ॿ]{3}/);
});

test('M12. a crash shows a plain screen with a way out, and keeps the tracker', async ({ page, context }) => {
  await openSample(page, 1);
  await answerAll(page);
  await page.getByRole('button', { name: 'See my letter' }).first().click();
  await page.getByTestId('sent').click();
  // A second page without the watch that fails a test on any error: this one is meant to break.
  const broken = await context.newPage();
  await broken.goto('/');
  await broken.evaluate(() => sessionStorage.setItem('crda:session', '{"report":{"accounts":null}}'));
  await broken.reload();
  await expect(broken.getByRole('heading', { name: 'Something went wrong, your tracker is safe' })).toBeVisible();
  await broken.getByRole('button', { name: 'Reload' }).click();
  await expect(broken.getByRole('heading', { name: 'Something went wrong, your tracker is safe' })).toBeVisible();
  await broken.getByRole('button', { name: 'Go to Home and start this report again' }).click();
  await expect(broken.getByRole('button', { name: 'Try with a sample report' })).toBeVisible();
  await broken.goto('/#/tracker');
  await expect(broken.getByTestId('ring')).toBeVisible();
});

test('the page says it is loading before the app arrives', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/assets/index-*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByText('Loading…')).toBeVisible();
  release();
  await expect(page.getByRole('button', { name: 'Try with a sample report' })).toBeVisible();
  await expect(page.getByText('Loading…')).toHaveCount(0);
});

test('an upload with no connection says what to do', async ({ page, context }) => {
  await page.goto('/');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Upload my report' }).click();
  await page.locator('input[type=file]').setInputFiles(file(1, 'pdf'));
  await expect(page.getByTestId('upload-error')).toHaveText(/Check your connection/);
  await context.setOffline(false);
  await page.reload();
  await page.route('**/api/*', (r) => r.fulfill({ status: 503, json: {} }));
  await page.clock.setFixedTime(new Date('2026-12-26T09:00:00+05:30'));
  await page.locator('input[type=file]').setInputFiles(file(1, 'pdf'));
  await answerFromKey(page, 1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You confirmed 2 errors');
});
