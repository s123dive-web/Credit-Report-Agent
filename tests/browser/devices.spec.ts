import { answerAll, expect, expected, fits, openSample, results, shot, test, tour } from './helpers';

// CSS sizes. The two foldable sizes are close to an OnePlus Open, not measured on one.
const SCREENS = {
  'small phone': [320, 568], 'Android phone': [412, 915], 'iPhone': [390, 844], 'phone on its side': [844, 390],
  'foldable, closed': [411, 930], 'foldable, open': [830, 910], 'tablet': [820, 1180], 'tablet on its side': [1180, 820],
  'laptop': [1366, 768], 'desktop': [1920, 1080], 'large monitor': [2560, 1440],
} as const;

for (const [name, [width, height]] of Object.entries(SCREENS)) {
  test(`every screen fits: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await tour(page, async (where) => {
      await fits(page);
      const broken = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *, nav *, header *')].filter((e) => {
        const box = e.getBoundingClientRect();
        if (!box.width || e.closest('.sr, svg')) return false;
        // Past the edge of the screen, or a control whose words are cut off.
        return box.right > innerWidth + 1 || box.left < -1 || (e.matches('button, a, summary, h1, h2, h3, .tile b') && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0
          && getComputedStyle(e).display !== 'inline');
      }).map((e) => `${e.tagName}.${e.className}`).slice(0, 4));
      expect(broken, where).toEqual([]);
    });
  });
}

test('the layout uses the room it has', async ({ page }) => {
  await openSample(page, 2);
  const columns = () => page.locator('.entries .cards').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  expect(await columns()).toBe(1);
  await page.setViewportSize({ width: 830, height: 910 });
  expect(await columns()).toBe(2);
  await shot(page, '18-dashboard-foldable');
  await page.setViewportSize({ width: 1440, height: 900 });
  await shot(page, '19-dashboard-desktop');
});

test('a large amount is never split inside the number', async ({ page }) => {
  await openSample(page, 2);
  await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('crda:session')!) as { report: { accounts: { current_balance: number }[] } };
    s.report.accounts[0]!.current_balance = 123456789;
    sessionStorage.setItem('crda:session', JSON.stringify(s));
  });
  await page.reload();
  const total = page.locator('.tile b', { hasText: /12,7/ });
  for (const width of [320, 360, 390, 830, 1000, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // One line box per line of text: the digits must sit in a single one.
    expect(await total.evaluate((e) => {
      const node = e.firstChild!;
      const range = document.createRange();
      range.setStart(node, node.textContent!.search(/\d/));
      range.setEnd(node, node.textContent!.length);
      return [range.getClientRects().length, e.scrollWidth <= e.clientWidth + 1];
    }), String(width)).toEqual([1, true]);
  }
});

test('unfolding the phone in the middle of a question keeps the place and the answers', async ({ page }) => {
  await page.setViewportSize({ width: 411, height: 930 });
  await openSample(page, 2);
  await page.getByRole('button', { name: /^Answer \d/ }).click();
  await page.getByRole('button', { name: /^Yes, this is wrong/ }).click();
  await page.getByRole('button', { name: /^No, I paid on time/ }).click();
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.setViewportSize({ width: 830, height: 910 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByText('Question 3 of')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Yes, I repaid it in full/ })).toBeInViewport();
  await fits(page);
});

test('on a phone, the next action is on screen without scrolling', async ({ page }) => {
  await openSample(page, 1);
  await expect(page.getByRole('button', { name: /^Answer 3/ })).toBeInViewport();
  await answerAll(page);
  await expect(page.getByRole('button', { name: 'See my letter' }).first()).toBeInViewport();
});

for (const id of [1, 2, 3, 4]) {
  test(`the demo shortcut gives sample ${id} the same result as answering each question`, async ({ page }) => {
    await openSample(page, id);
    await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
    expect(await results(page)).toEqual(expected(id));
    await expect(page.getByText(/^0 of \d letters? sent$/)).toBeVisible();
  });
}

test('choosing a month shows who was marked late', async ({ page }) => {
  await openSample(page, 2);
  await page.getByRole('button', { name: /^March 2026: 2 on time, 1 late/ }).click();
  await expect(page.locator('.readout')).toContainText('Late: SAHYADRI BANK');
});

test('the tracker says what to do next', async ({ page }) => {
  await openSample(page, 1);
  await page.getByRole('button', { name: 'Use the sample borrower’s answers' }).click();
  for (let i = 0; i < 2; i++) {
    await page.locator('.nextup button').first().click();
    await page.getByTestId('sent').click();
    if (!i) await page.locator('.nextstep').getByRole('button', { name: 'See them' }).click();
  }
  await expect(page.locator('.nextstep')).toContainText('Nothing to do now');
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(page.locator('.nextstep')).toContainText('Has it been fixed?');
  await expect(page.locator('.tiles')).toContainText('Rs 200');
  // One dispute is open at a time, and choosing another shows that one.
  const [first, second] = [page.locator('.lanes button').first(), page.locator('.lanes button').nth(1)];
  await second.click();
  await expect(page.locator('.case')).toHaveCount(1);
  await expect(page.locator('.case h2')).toHaveText(await second.locator('b').innerText());
  await page.getByRole('button', { name: 'Go to this case' }).click();
  await expect(page.locator('.case h2')).toHaveText(await first.locator('b').innerText());
  await expect(page.locator('.case')).toBeFocused();
});
