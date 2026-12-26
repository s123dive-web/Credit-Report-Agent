import { answerAll, expect, expected, fits, openSample, results, shot, test } from './helpers';

test('1. sample 1 from Home to the claim', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('CIBIL');
  await expect(page.getByText('CIBIL reports only for now.')).toBeVisible();
  await expect(page.getByText("We don't store your credit report.")).toBeVisible();
  await shot(page, '01-home');
  await page.getByRole('button', { name: 'Try with a sample report' }).click();
  await shot(page, '02-samples');
  await page.getByRole('button', { name: /Closed loans still shown/ }).click();
  await expect(page.getByText('Step 2 of 5')).toBeVisible();

  const verdict = page.getByTestId('verdict');
  await expect(verdict).toHaveText('4 accounts.2 fine1 looks wrong1 to confirm');
  await shot(page, '04-report');
  await verdict.getByRole('button', { name: '1 looks wrong' }).click();
  await expect(page.locator('[data-testid^="card-"]')).toHaveCount(1);
  await expect(page.getByTestId('card-A1')).toHaveAttribute('data-state', 'wrong');
  // The read check stays one tap away.
  await page.getByRole('button', { name: 'Correct something I read wrong' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('I found 3 loans and 1 card. Does that look right?');
  await shot(page, '03-read-check');
  await page.getByRole('button', { name: 'Yes, that looks right' }).click();

  // Nothing can be drafted before an answer (M4).
  await page.goto('/#/letter/A1%3Abalance_after_closure');
  await expect(page.getByTestId('letter')).toHaveCount(0);
  await page.goto('/#/report');
  await page.getByRole('button', { name: /^Answer/ }).click();
  await shot(page, '05-question-details');
  await page.goto('/#/report');
  await answerAll(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You confirmed 2 errors');
  await shot(page, '06-result');

  await page.getByTestId('result-A1:balance_after_closure').getByRole('button', { name: 'See my letter' }).click();
  await expect(page.getByTestId('letter')).toHaveValue(/KONKAN FINANCE LTD[\s\S]*Rs 38,400/);
  await expect(page.getByText('It is not legal or financial advice.')).toBeVisible();
  await shot(page, '07-letter');
  await page.getByLabel('Lender’s complaints email').fill('help@konkan.example');
  await expect(page.locator('a.button.primary')).toHaveAttribute('href', /^mailto:help@konkan\.example\?subject=/);
  await page.getByText('Other ways to send').click();
  await expect(page.locator('details a[href^="mailto:CIBILinfo@transunion.com"]')).toBeVisible();
  await page.getByRole('button', { name: 'I’ve sent it' }).click();

  await expect(page.getByTestId('ring')).toHaveAttribute('aria-label', 'Day 0 of 30. 30 days left.');
  await expect(page.getByText('Sent on 26 December 2026. 30 days end on 25 January 2027.')).toBeVisible();
  await shot(page, '08-tracker');
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(page.getByTestId('meter')).toContainText('Rs 100 owed so far');
  await expect(page.getByRole('heading', { name: 'Has this been fixed?' })).toBeVisible();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await page.getByRole('button', { name: 'Draft my claim' }).click();
  await expect(page.getByTestId('claim')).toHaveValue(/Days late: 1\nAmount claimed up to today: Rs 100/);
  await page.getByTestId('meter').scrollIntoViewIfNeeded();
  await shot(page, '09-meter');
  await page.getByRole('button', { name: 'Day 40' }).click();
  await expect(page.getByTestId('claim')).toHaveValue(/Rs 1,000/);

  await page.getByRole('button', { name: 'Yes, it is fixed' }).click();
  await page.getByLabel('Date it was fixed').fill('2027-01-28');
  await page.getByRole('button', { name: 'Close this case' }).click();
  await expect(page.getByText('Fixed on 28 January 2027. This case is closed.')).toBeVisible();
  await expect(page.getByTestId('meter')).toContainText('Rs 300 owed in all');
});

for (const id of [2, 3, 4]) {
  test(`2. sample ${id} shows exactly the flags in the answer key`, async ({ page }) => {
    await openSample(page, id);
    await answerAll(page);
    expect(await results(page)).toEqual(expected(id));
    await fits(page);
  });
}
test('2. sample 5 is clean but too old', async ({ page }) => {
  await openSample(page, 5);
  await expect(page.getByTestId('stale')).toContainText('107 days old');
  await expect(page.getByTestId('stale')).toContainText('I found nothing wrong');
  await expect(page.getByRole('button', { name: /^Answer/ })).toHaveCount(0);
  await expect(page.locator('[data-state="fine"]')).toHaveCount(3);
  await shot(page, '10-stale');
});

test('6. Hindi and back on three screens', async ({ page }) => {
  await page.goto('/');
  const check = async () => {
    await fits(page);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/\{\w+\}|undefined|\b(home|report|card|q|tracker)\.\w+/);
  };
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await check();
  await shot(page, '11-home-hindi');
  await page.locator('.stack .primary').click();
  await page.locator('.picker button').nth(1).click();
  await check();
  await expect(page.getByTestId('verdict')).toContainText('खाते');
  await shot(page, '12-report-hindi');
  await page.locator('.dock .primary').click();
  await check();
  await page.locator('.term').first().click();
  await expect(page.getByRole('dialog')).toContainText('आपका नाम');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Is all of this correct?');
  // Remembered on the next visit.
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await page.goto('/#/home');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
});

test('7. a refresh resumes the same question, and Back works', async ({ page }) => {
  await openSample(page, 2);
  await page.getByRole('button', { name: /^Answer/ }).click();
  await page.getByRole('button', { name: 'Yes, all correct' }).click();
  await page.getByRole('button', { name: 'Yes, all mine' }).click();
  await expect(page.getByText('Question 3 of')).toBeVisible();
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByText('Question 3 of')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Question 2 of')).toBeVisible();
  await expect(page.getByText('Your answer: Yes')).toBeVisible();
});

test('8. sample mode and the tracker work with the network off', async ({ page, context }) => {
  await page.goto('/');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Try with a sample report' }).click();
  await page.locator('.picker button').nth(2).click();
  await answerAll(page);
  expect(await results(page)).toEqual(expected(3));
  await page.getByRole('button', { name: 'See my letter' }).first().click();
  await page.getByRole('button', { name: 'I’ve sent it' }).click();
  await expect(page.getByTestId('ring')).toBeVisible();
});

test('10. the sample path works by keyboard alone', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/');
  /** Tabs until the control with this name has focus, then presses it. */
  const press = async (name: RegExp) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        return e.getAttribute('aria-label') ?? e.innerText ?? '';
      });
      if (name.test(label.trim())) {
        const outlined = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle !== 'none');
        expect(outlined, `focus is visible on ${name}`).toBe(true);
        await page.keyboard.press('Enter');
        return;
      }
    }
    throw new Error(`could not reach ${name} with the keyboard`);
  };
  await press(/^Try with a sample/);
  await press(/Closed loans still/);
  await press(/^Answer 4/);
  await press(/^Yes, all correct/);
  await press(/^Yes, all mine/);
  await press(/^Yes$/);
  await press(/^Yes$/);
  await press(/^See my letter/);
  await press(/^I’ve sent it/);
  await expect(page.getByTestId('ring')).toBeVisible();
  await press(/^Day 31/);
  await press(/^Not yet/);
  await press(/^Draft my claim/);
  await expect(page.getByTestId('claim')).toBeVisible();
});
