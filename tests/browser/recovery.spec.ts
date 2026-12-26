import { answerAll, expect, openSample, right, test } from './helpers';

test('a damaged tracker can be downloaded, then reset', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('crda:data', '{"version":2,"cases":[{');
    }
  });
  await page.goto('/');
  await expect(page.getByText('Your saved tracker could not be read.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download saved text' }).click();
  expect((await download).suggestedFilename()).toBe('tracker-recovered.txt');
  await page.getByRole('button', { name: 'Start again' }).click();
  await page.reload();
  await expect(page.getByText('could not be read')).toHaveCount(0);
});

test('the app works when the browser refuses to store anything', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { get() { throw new DOMException('denied', 'SecurityError'); } });
    }
  });
  await page.goto('/');
  await expect(page.getByText('This browser is not saving data')).toBeVisible();
  await page.getByRole('button', { name: 'Try with a sample report' }).click();
  await answerAll(page);
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await page.getByRole('button', { name: /^I already sent it/ }).click();
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  await expect(page.getByTestId('ring')).toBeVisible();
});

test('two open tabs keep each other’s cases, and a returning visitor lands on the tracker', async ({ page, context }) => {
  const other = await context.newPage();
  await openSample(page, 1);
  await openSample(other, 2);
  for (const p of [page, other]) {
    await answerAll(p);
    await p.getByRole('button', { name: 'Read and send' }).first().click();
    await p.getByRole('button', { name: /^I already sent it/ }).click();
    await p.getByRole('button', { name: 'Tracker', exact: true }).click();
  }
  await expect(page.locator('.lanes button')).toHaveCount(2);
  await expect(other.locator('.lanes button')).toHaveCount(2);
  const back = await context.newPage();
  await back.goto('/');
  await expect(back.locator('.lanes button')).toHaveCount(2);
  await back.getByText('Your data: export or delete').click();
  await back.getByRole('button', { name: 'Delete my data' }).click();
  await back.getByRole('button', { name: 'Tap again to delete everything' }).click();
  await expect(back.getByText('Everything has been deleted')).toBeVisible();
  await back.reload();
  await expect(back.locator('.lanes button')).toHaveCount(0);
});

test('changing an answer removes the letter', async ({ page }) => {
  await openSample(page, 1);
  await answerAll(page);
  await page.getByTestId('result-A1:balance_after_closure').getByRole('button', { name: 'Change my answer' }).click();
  // It opens the report at that finding, where the other answer is one tap away.
  await expect(right(page, 'A1:balance_after_closure')).toBeInViewport();
  await right(page, 'A1:balance_after_closure').click();
  await page.locator('.nextbar .primary').click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your letter about MALWA');
  await page.getByRole('button', { name: 'See all results' }).click();
  await expect(page.getByText('A correct entry cannot be removed by disputing it')).toBeVisible();
  await page.goto('/#/letter/A1%3Abalance_after_closure');
  await expect(page.getByTestId('letter')).toHaveCount(0);
});

test('a correction on the read check changes the findings', async ({ page }) => {
  await page.goto('/#/samples');
  await page.locator('.picker button').first().click();
  await page.getByRole('button', { name: 'Correct something I read wrong' }).click();
  await page.locator('.read', { hasText: 'KONKAN' }).locator('summary').first().click();
  await page.getByLabel('Date Closed').fill('31/02/2026');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Enter dates as DD/MM/YYYY.')).toBeVisible();
  await page.getByLabel('Date Closed').fill('14/03/2026');
  await page.getByLabel('Current Balance').fill('0');
  await page.getByLabel('Amount Overdue').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Yes, that looks right' }).click();
  await expect(page.getByTestId('card-A1')).toHaveAttribute('data-state', 'fine');
});
