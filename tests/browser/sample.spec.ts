import { answerAll, expect, expected, fits, openSample, results, right, shot, test, wrong, sendAll } from './helpers';

test('1. sample 1 from Home to the claim', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('CIBIL');
  await expect(page.getByText('CIBIL reports only for now.')).toBeVisible();
  await expect(page.getByText("We don't store your credit report.")).toBeVisible();
  await shot(page, '01-home');
  // One tap opens the first sample. The other four are one link away.
  await page.getByRole('button', { name: 'See all 5 sample reports' }).click();
  await expect(page.locator('.picker button')).toHaveCount(5);
  await shot(page, '02-samples');
  await page.goBack();
  await page.getByRole('button', { name: 'Try with a sample report' }).click();
  await expect(page.getByText('Step 2 of 5')).toBeVisible();

  const verdict = page.getByTestId('verdict');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 of 4 accounts need a look');
  await expect(verdict).toHaveText('1 looks wrong1 to confirm2 fine');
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
  await expect(page.locator('.pick[aria-pressed="true"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm 2 findings' }).click();
  await expect(wrong(page, 'A1:balance_after_closure')).toContainText('I write a letter');
  await expect(wrong(page, 'A1:balance_after_closure')).toBeInViewport();
  await shot(page, '05-question');
  await answerAll(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You confirmed 2 errors');
  await shot(page, '06-result');

  await page.getByTestId('result-A1:balance_after_closure').getByRole('button', { name: 'Read and send' }).click();
  await expect(page.getByTestId('letter')).toHaveValue(/KONKAN FINANCE LTD[\s\S]*Rs 38,400/);
  await expect(page.getByText('It is not legal or financial advice.')).toBeVisible();
  await shot(page, '07-letter');
  await page.getByLabel('Lender’s complaints email').fill('help@konkan.example');
  await expect(page.locator('a.button.primary')).toHaveAttribute('href', /^mailto:help@konkan\.example\?subject=/);
  await page.getByText('Other ways to send').click();
  await expect(page.locator('details a[href^="mailto:CIBILinfo@transunion.com"]')).toBeVisible();
  // Sending one letter opens the next, with no list in between.
  await page.getByRole('button', { name: /^I already sent it/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('MALWA');
  await expect(page.getByText('1 of 2 letters sent')).toBeVisible();
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();

  await expect(page.getByTestId('ring')).toHaveAttribute('aria-label', 'Day 0 of 30. 30 days left.');
  await expect(page.getByText('Sent on 26 December 2026. 30 days end on 25 January 2027.')).toBeVisible();
  // One dispute: nothing to pick from.
  await expect(page.locator('.lanes')).toHaveCount(0);
  await shot(page, '08-tracker');
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(page.getByTestId('meter')).toContainText('Rs 100 owed so far');
  await expect(page.locator('.nextstep')).toContainText('Time is up for KONKAN FINANCE LTD. Has it been fixed?');
  // One tap: "Not yet" opens the claim.
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.getByTestId('claim')).toHaveValue(/Days late: 1\nAmount claimed up to today: Rs 100/);
  await page.getByTestId('meter').scrollIntoViewIfNeeded();
  await shot(page, '09-meter');
  await page.getByRole('button', { name: 'Day 40' }).click();
  await expect(page.getByTestId('claim')).toHaveValue(/Rs 1,000/);

  // One tap closes it as fixed today. The date can be put right, and is checked.
  await page.getByRole('button', { name: 'It has been fixed' }).click();
  await expect(page.getByText('Fixed on 4 February 2027. This case is closed.')).toBeVisible();
  await page.getByLabel('Date it was fixed').fill('2026-12-01');
  await expect(page.getByText('Choose a date between the day you sent it and today.')).toBeVisible();
  await expect(page.getByTestId('meter')).toContainText('Rs 1,000 owed in all');
  await page.getByLabel('Date it was fixed').fill('2027-01-28');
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
  await expect(page.locator('.finding, .pick')).toHaveCount(0);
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
  await page.locator('.problems + .link').click();
  await page.locator('.picker button').nth(1).click();
  await check();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('खाते');
  await shot(page, '12-report-hindi');
  await page.locator('.nextbar .primary').click();
  await check();
  await page.getByTestId('card-details').locator('summary').click();
  await page.getByTestId('card-details').locator('.term').first().click();
  await expect(page.getByRole('dialog')).toContainText('आपका नाम');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('3 of 4 accounts need a look');
  // Remembered on the next visit.
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await page.goto('/#/home');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
});

test('7. a refresh keeps the answers, and Back works', async ({ page }) => {
  await openSample(page, 2);
  await wrong(page, 'B1:late_mark_after_closure').click();
  await right(page, 'B2:wrong_overdue_mark').click();
  await page.reload();
  await expect(wrong(page, 'B1:late_mark_after_closure')).toHaveAttribute('aria-pressed', 'true');
  await expect(right(page, 'B2:wrong_overdue_mark')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ask-B3:wrong_status')).toHaveAttribute('data-state', 'open');
  await expect(page.getByRole('button', { name: 'Confirm 1 more' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip to my letter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your letter about');
  await page.goBack();
  await expect(wrong(page, 'B1:late_mark_after_closure')).toHaveAttribute('aria-pressed', 'true');
});

test('8. sample mode and the tracker work with the network off', async ({ page, context }) => {
  await page.goto('/');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'See all 5 sample reports' }).click();
  await page.locator('.picker button').nth(2).click();
  await answerAll(page);
  expect(await results(page)).toEqual(expected(3));
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await sendAll(page);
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
  await press(/^Confirm 2/);
  await press(/^Yes, this is wrong/);
  await press(/^Yes, I closed it/);
  await page.locator('h1').focus();
  await press(/^Read and send 2 letters/);
  await press(/^I already sent it/);
  await expect(page.getByText('1 of 2 letters sent')).toBeVisible();
  await press(/^I already sent it/);
  await expect(page.getByTestId('ring')).toBeVisible();
  await press(/^Day 31/);
  await press(/^Not yet/);
  await expect(page.getByTestId('claim')).toBeVisible();
});

test('one tap settles a finding on the report, and the other button changes it', async ({ page }) => {
  await openSample(page, 1);
  const url = page.url();
  const key = 'A4:closed_still_open';
  await expect(wrong(page, key)).toContainText('I write a letter');
  await expect(right(page, key)).toContainText('No letter');
  await right(page, key).click();
  await expect(page.getByTestId(`ask-${key}`)).toHaveAttribute('data-state', 'correct');
  await expect(page.getByRole('button', { name: /^(Skip to|Read and send)/ })).toHaveCount(0);
  const before = await page.locator('.cards .acct h3').allInnerTexts();
  await wrong(page, key).click();
  await expect(page.getByTestId(`ask-${key}`)).toHaveAttribute('data-state', 'disputed');
  await expect(wrong(page, key)).toContainText('Letter ready');
  await expect(right(page, key)).toHaveAttribute('aria-pressed', 'false');
  // Nothing moved, and it is the same page.
  expect(await page.locator('.cards .acct h3').allInnerTexts()).toEqual(before);
  expect(page.url()).toBe(url);
  await page.getByTestId(`ask-${key}`).getByRole('button', { name: 'Not sure' }).click();
  await expect(page.getByTestId(`ask-${key}`)).toHaveAttribute('data-state', 'parked');
  await right(page, 'A1:balance_after_closure').click();
  await page.locator('.nextbar .primary').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nothing to dispute');
});

test('from the report to the letters takes one tap a finding, and one more', async ({ page }) => {
  await openSample(page, 2);
  let taps = 0;
  for (const b of await page.locator('.pick.dispute').all()) { await b.click(); taps++; }
  await expect(page.getByText('All answered. 3 letters are ready.')).toBeVisible();
  await page.getByRole('button', { name: 'Read and send 3 letters' }).click();
  // Straight to the first letter, not to a list.
  await expect(page.getByTestId('letter')).toBeVisible();
  expect(taps + 1).toBe(4);
  await page.getByRole('button', { name: 'See all results' }).click();
  expect(await results(page)).toEqual(expected(2));
});

test('one button confirms everything the report itself contradicts, and nothing else', async ({ page }) => {
  await openSample(page, 4);
  await page.getByRole('button', { name: /^Yes, all 2 marked/ }).click();
  const state = (key: string) => page.getByTestId(`ask-${key}`);
  await expect(state('details:wrong_personal_details')).toHaveAttribute('data-state', 'disputed');
  await expect(state('D1:closing_date_before_opening_date')).toHaveAttribute('data-state', 'disputed');
  // Only the borrower knows whether this one was repaid, so it still waits for its own answer.
  await expect(state('D2:late_update_after_repayment')).toHaveAttribute('data-state', 'open');
  await expect(page.getByRole('button', { name: /^Yes, all/ })).toHaveCount(0);
  // One sure finding needs no such button.
  await openSample(page, 1);
  await expect(page.locator('.finding')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Yes, all/ })).toHaveCount(0);
});

test('an account can be marked as not mine, and taken back', async ({ page }) => {
  await openSample(page, 1);
  await page.getByTestId('card-A1').getByRole('button', { name: 'Not my account' }).click();
  await expect(wrong(page, 'A1:not_your_loan')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('card-A1').locator('.finding')).toHaveCount(1);
  await expect(wrong(page, 'A1:not_your_loan')).toBeInViewport();
  await right(page, 'A1:not_your_loan').click();
  // Mine after all: what was found in it is asked again, and nothing was answered for the borrower.
  await expect(page.getByTestId('ask-A1:balance_after_closure')).toHaveAttribute('data-state', 'open');
  await page.getByTestId('card-A1').getByRole('button', { name: 'Not my account' }).click();
  await right(page, 'A4:closed_still_open').click();
  await page.locator('.nextbar .primary').click();
  await page.goto('./#/result');
  await expect(page.getByTestId('result-A1:not_your_loan')).toBeVisible();
  expect(await results(page)).toEqual(['A1:not_your_loan']);
});

test('marking one account as not mine does not answer for another', async ({ page }) => {
  await openSample(page, 3);
  await page.getByTestId('card-C2').getByRole('button', { name: 'Not my account' }).click();
  await expect(page.getByTestId('ask-C2:not_your_loan')).toHaveAttribute('data-state', 'disputed');
  await expect(page.getByTestId('ask-C3:not_your_loan')).toHaveAttribute('data-state', 'open');
});

test('several late months take one tap, or can be picked', async ({ page }) => {
  await openSample(page, 2);
  await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('crda:session')!) as { report: { accounts: { ref: string; payment_history: Record<string, string> }[] } };
    s.report.accounts.find((a) => a.ref === 'B2')!.payment_history['2026-04'] = '060';
    sessionStorage.setItem('crda:session', JSON.stringify(s));
  });
  await page.reload();
  const key = 'B2:wrong_overdue_mark';
  const ask = page.getByTestId(`ask-${key}`);
  await expect(ask).toContainText('Marked late in March 2026, April 2026.');
  await wrong(page, key).click();
  await expect(ask).toHaveAttribute('data-state', 'disputed');
  await ask.getByRole('button', { name: 'Only some months are wrong' }).click();
  await expect(ask.getByRole('button', { name: 'Tap the wrong months first' })).toBeDisabled();
  await ask.getByRole('button', { name: /April 2026/ }).click();
  await ask.getByRole('button', { name: '1 month is wrong' }).click();
  await expect(wrong(page, key)).toContainText('1 month is wrong');
  await page.goto('/#/letter/B2%3Awrong_overdue_mark');
  await expect(page.getByTestId('letter').first()).toHaveValue(/April 2026/);
  await expect(page.getByTestId('letter').first()).not.toHaveValue(/March 2026/);
});

test('a wrong detail is typed in once, and can be undone', async ({ page }) => {
  await openSample(page, 1);
  const card = page.getByTestId('card-details');
  await card.locator('summary').click();
  await card.getByRole('button', { name: 'This is wrong: Name' }).click();
  await card.getByRole('button', { name: 'Write a letter to correct this' }).click();
  await expect(card.getByRole('alert')).toContainText('Type the correct value');
  // Only the capitals differ, so the report is not wrong.
  await card.locator('input').fill('anil r deshmukh');
  await card.getByRole('button', { name: 'Write a letter to correct this' }).click();
  await expect(card.getByRole('alert')).toBeVisible();
  await card.locator('input').fill('Anil Deshmukh');
  await card.getByRole('button', { name: 'Write a letter to correct this' }).click();
  await expect(page.getByTestId('ask-details:wrong_personal_details')).toHaveAttribute('data-state', 'disputed');
  await expect(card).toContainText('Anil Deshmukh');
  await card.locator('summary').click();
  await card.getByRole('button', { name: 'It is right after all: Name' }).click();
  await expect(page.getByTestId('ask-details:wrong_personal_details')).toHaveCount(0);
});

test('Home lets you answer a finding on the spot, and opens its report', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('.example');
  await expect(hero).not.toContainText('Letter drafted');
  // It says it is an example before it names a lender.
  const label = hero.getByText('Example, not your report.');
  await expect(label).toBeVisible();
  expect((await label.boundingBox())!.y).toBeLessThan((await hero.getByText('COROMANDEL AUTO FIN').first().boundingBox())!.y);
  await hero.getByRole('button', { name: 'No, the report is right' }).click();
  await expect(hero.getByRole('status')).toContainText('No letter');
  await hero.getByRole('button', { name: 'Yes, this is wrong' }).click();
  await expect(hero.getByRole('status')).toContainText('Letter drafted');
  await hero.getByRole('button', { name: 'Open this whole report' }).click();
  await expect(page.getByTestId('verdict')).toBeVisible();
});

test('on a small phone a finding, its evidence and both answers are on screen together', async ({ page }) => {
  for (const [id, keys] of [[1, ['A1:balance_after_closure', 'A4:closed_still_open']], [2, ['B1:late_mark_after_closure', 'B2:wrong_overdue_mark', 'B3:wrong_status']]] as const) {
    await openSample(page, id);
    for (const key of keys) {
      const finding = page.getByTestId(`ask-${key}`);
      await finding.evaluate((e) => e.scrollIntoView({ block: 'start' }));
      const box = async (css: string) => (await finding.locator(css).first().boundingBox())!;
      const [title, proof, yes, no, bar] = [await box('h4'), await box('.strip12, .facts2'), await box('.pick.dispute'), await box('.pick.keep'), (await page.locator('.nextbar').boundingBox())!];
      expect(title.y).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(proof.y).toBeGreaterThanOrEqual(title.y + title.height);
      expect(yes.y).toBeGreaterThanOrEqual(proof.y + proof.height);
      expect(Math.max(yes.y + yes.height, no.y + no.height)).toBeLessThanOrEqual(page.viewportSize()!.height);
    }
  }
});

test('the report leads with what needs a look, and keeps entries that are fine short', async ({ page }) => {
  await openSample(page, 1);
  // One main action, at the top.
  await expect(page.locator('.button.primary')).toHaveCount(1);
  await expect(page.locator('.cards .acct')).toHaveCount(2);
  await expect(page.locator('.cards .acct').first()).toContainText('This looks wrong');
  const fine = page.locator('.rows .acct');
  // Two entries, and the borrower's own details.
  await expect(fine).toHaveCount(3);
  await expect(fine.last()).toContainText('Your personal details');
  expect((await fine.first().boundingBox())!.height).toBeLessThan(100);
  await expect(fine.first().locator('.strip12')).toBeHidden();
  await fine.first().locator('summary').click();
  await expect(fine.first().locator('.strip12')).toBeVisible();
});

test('the mail app opens without an address, and a mistyped one is caught', async ({ page }) => {
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  const mail = page.locator('a.button.primary');
  await expect(mail).toHaveAttribute('href', /^mailto:\?/);
  await page.getByLabel('Lender’s complaints email').fill('help@konkan');
  await expect(page.getByText('Check this email address')).toBeVisible();
  await expect(mail).not.toHaveAttribute('href');
});

test('a dispute whose time is up comes before letters still to send', async ({ page }) => {
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await page.getByTestId('sent').click();
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  await expect(page.locator('.nextstep .button')).toHaveText('Open the next letter');
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(page.locator('.nextstep')).toContainText('Has it been fixed?');
  await page.getByRole('button', { name: /^1 more letter is ready to send/ }).click();
  await expect(page.getByTestId('letter')).toBeVisible();
  await expect(page.getByTestId('sent')).toBeInViewport();
});

test('the claim opens the mail app without an address, and the header link stays on one line', async ({ page }) => {
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await page.getByTestId('sent').click();
  await page.getByTestId('sent').click();
  await page.getByRole('button', { name: 'Day 31' }).click();
  await page.getByRole('button', { name: 'Not yet' }).click();
  const mail = page.locator('.claim a.button.primary');
  await expect(mail).toHaveAttribute('href', /^mailto:\?/);
  await page.getByLabel('Email address you used').fill('help@konkan');
  await expect(mail).not.toHaveAttribute('href');
  await page.goto('./#/samples');
  const lines = await page.getByRole('button', { name: 'Tracker', exact: true }).evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return r.getClientRects().length;
  });
  expect(lines).toBe(1);
});

test('each sample says what is inside, and the count is right', async ({ page }) => {
  for (const id of [1, 2, 3, 4]) {
    await page.goto('./#/samples');
    const card = page.locator('.picker button').nth(id - 1);
    const n = /(\d+) to confirm/.exec(await card.innerText())![1]!;
    await card.click();
    await expect(page.getByRole('button', { name: new RegExp(`^Confirm ${n} finding`) })).toBeVisible();
  }
});

test('a problem on Home opens a report that has it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^A duplicate and a stranger/ }).click();
  await expect(page.getByTestId('verdict')).toBeVisible();
  await expect(page.locator('[data-testid^="card-"]', { has: page.locator('.pick') })).not.toHaveCount(0);
});

test('two letters and a claim take one tap for each decision', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  // Both actions are on screen at once, without scrolling.
  await expect(page.getByRole('link', { name: 'Open my mail app' }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('sent')).toBeInViewport({ ratio: 1 });
  // Opening the mail app never counts as sending.
  await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault()));
  await page.getByRole('link', { name: 'Open my mail app' }).first().click();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('KONKAN');
  // Now the strong button is the next step, and says what it does.
  await expect(page.getByTestId('nextbar')).toContainText('Did you send it?');
  await expect(page.locator('.nextbar .button.primary')).toHaveText('Yes, I sent itStart the 30-day count');
  await page.getByTestId('sent').click();
  await page.getByTestId('sent').click();
  await expect(page.locator('.nextstep')).toContainText('Nothing to do now');
  await page.getByRole('button', { name: 'Day 31' }).click();
  // Nothing is claimed until the borrower says it is not fixed.
  await expect(page.getByTestId('claim')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Not yet' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.locator('.claim a.button.primary')).toBeInViewport({ ratio: 1 });
});

test('marking a letter as sent says so, says what is next, and can be undone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await expect(page.getByTestId('nextbar')).toContainText('Now email this letter.');
  await expect(page.locator('.nextbar .button.primary')).toHaveText('Open my mail app');
  // A double tap counts once.
  await page.getByTestId('sent').dblclick();
  const note = page.getByTestId('just-sent');
  await expect(note).toContainText('Marked as sent: MALWA SMALL FIN BANK');
  await expect(note).toContainText('30 days end on 25 January 2027.');
  await expect(note).toContainText('Next: send the letter below.');
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('1 of 2 letters sent')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('KONKAN');
  await expect(page.getByTestId('sent')).toBeInViewport({ ratio: 1 });
  await note.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('MALWA');
  await expect(page.getByText('0 of 2 letters sent')).toBeVisible();
  await sendAll(page);
  // After the last one: the tracker, with one thing to do.
  await expect(note).toContainText('KONKAN');
  await expect(page.locator('.nextstep')).toContainText('Nothing to do now. Wait for a reply until 16 January 2027.');
  // The page says the borrower's part is done: the panel's title, and every step ticked.
  await expect(page.locator('.nextstep h2')).toHaveText('You are done for now');
  await expect(page.locator('.agent li.done')).toHaveCount(5);
  await expect(page.locator('.agent [aria-current]')).toHaveCount(0);
  await expect(page.locator('.agent .guide')).toHaveText('All 5 steps done for now. Nothing more to do until 16 January 2027.');
  // When time is up there is a step again.
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(page.locator('.nextstep h2')).toHaveText('Your next step');
  await expect(page.locator('.agent li.now')).toHaveCount(1);
  await page.getByRole('button', { name: 'Day 0' }).click();
  await expect(page.locator('.agent li.done')).toHaveCount(5);
  await expect(page.locator('.button.primary')).toHaveCount(1);
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Add the dates to my calendar' }).click();
  expect((await file).suggestedFilename()).toBe('dispute-dates.ics');
  await fits(page);
  // Leaving the page clears the message.
  await page.getByRole('button', { name: 'Check another report' }).click();
  await page.goBack();
  await expect(note).toHaveCount(0);
});

test('the tracker always has a next step, through the claims to the end', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await sendAll(page);
  const step = page.locator('.nextstep');
  await page.getByRole('button', { name: 'Day 21' }).click();
  // Never "wait until" a date that is today.
  await expect(step).toContainText('Wait for a reply until 25 January 2027.');
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(step).toContainText('Time is up for MALWA');
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(step).toContainText('Not fixed yet: MALWA SMALL FIN BANK. Your claim for Rs 100 is ready to send.');
  await expect(page.getByTestId('claimbar')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('claimbar')).toContainText('Now email this claim.');
  await page.evaluate(() => document.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) e.preventDefault(); }));
  await page.getByTestId('claimbar').getByRole('link').click();
  await expect(page.getByTestId('claimbar')).toContainText('Did you send it?');
  await page.getByTestId('claimbar').getByRole('button', { name: 'Yes, I sent it' }).click();
  // It says so, and moves on to the other dispute by itself.
  const note = page.getByTestId('just-sent');
  await expect(note).toContainText('Claim marked as sent: MALWA SMALL FIN BANK');
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(step).toContainText('Time is up for KONKAN');
  await expect(page.locator('.case h2')).toHaveText('KONKAN FINANCE LTD');
  await expect(step.getByRole('button', { name: 'Not yet' })).toBeInViewport({ ratio: 1 });
  // A mistake can be undone, and the claim is where it was.
  await note.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.case h2')).toHaveText('MALWA SMALL FIN BANK');
  await page.getByTestId('claimsent').click();
  // Fixed, but late: the money is still owed.
  await step.getByRole('button', { name: /^Yes, it is fixed/ }).click();
  await expect(step).toContainText('Fixed 1 day late: KONKAN FINANCE LTD. Rs 100 is owed to you.');
  await step.getByRole('button', { name: 'Skip this claim' }).click();
  await expect(step).toContainText('Claim sent: MALWA SMALL FIN BANK. Wait for a reply');
  await expect(page.getByText('You sent this claim on 26 January 2027.')).toBeVisible();
  await fits(page);
  await page.reload();
  await expect(page.locator('.lanes').getByText('Claim sent')).toBeVisible();
  await step.getByRole('button', { name: 'Skip this claim' }).click();
  await step.getByRole('button', { name: 'It has been fixed' }).click();
  await expect(step).toContainText('Every case is closed.');
  await expect(note).toHaveCount(0);
  await step.getByRole('button', { name: 'Check another report' }).click();
  await expect(page.locator('.hero')).toBeVisible();
});

test('closing a case by mistake can be undone, and an edited claim comes back', async ({ page }) => {
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await sendAll(page);
  await page.getByRole('button', { name: 'Day 31' }).click();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await page.getByTestId('claim').fill('My own words');
  await page.getByRole('button', { name: 'It has been fixed' }).click();
  await expect(page.getByTestId('claim')).not.toHaveValue('My own words');
  await page.getByRole('button', { name: 'Reopen this case' }).click();
  await expect(page.getByTestId('claim')).toHaveValue('My own words');
});

test('a letter sent on another day keeps that date, and a future date is refused', async ({ page }) => {
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  await page.getByRole('button', { name: 'Read and send' }).first().click();
  await page.getByText('Sent it on another day?').click();
  await page.getByLabel('Date sent').fill('2027-06-01');
  await page.getByTestId('sent').click();
  await expect(page.getByText('Choose a date that is not in the future.')).toBeVisible();
  await page.getByLabel('Date sent').fill('2026-12-20');
  await page.getByTestId('sent').click();
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  await expect(page.getByText(/Sent on 20 December 2026\./)).toBeVisible();
});
