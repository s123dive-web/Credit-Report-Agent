import { answerAll, expect, expected, fits, openSample, results, shot, test, tour, wrong, sendAll } from './helpers';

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

test('unfolding the phone half way keeps the answers', async ({ page }) => {
  await page.setViewportSize({ width: 411, height: 930 });
  await openSample(page, 2);
  await wrong(page, 'B1:late_mark_after_closure').click();
  await page.setViewportSize({ width: 830, height: 910 });
  await expect(wrong(page, 'B1:late_mark_after_closure')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ask-B3:wrong_status')).toHaveAttribute('data-state', 'open');
  await expect(page.getByRole('button', { name: 'Confirm 2 more' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Skip to my letter' })).toBeInViewport();
  await fits(page);
});

test('on a phone, the next action is on screen without scrolling', async ({ page }) => {
  await openSample(page, 1);
  await expect(page.getByRole('button', { name: 'Confirm 2 findings' })).toBeInViewport();
  await answerAll(page);
  await expect(page.getByRole('button', { name: 'Read and send' }).first()).toBeInViewport();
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
  await page.locator('.nextup button').first().click();
  await sendAll(page);
  await expect(page.locator('.nextstep')).toContainText('Nothing to do now');
  await page.getByRole('button', { name: 'Day 31' }).click();
  await expect(page.locator('.nextstep')).toContainText('Has it been fixed?');
  await expect(page.locator('.tiles')).toContainText('Rs 200');
  // One dispute is open at a time, and choosing another shows that one.
  const [first, second] = [page.locator('.lanes button').first(), page.locator('.lanes button').nth(1)];
  await second.click();
  await expect(page.locator('.case')).toHaveCount(1);
  await expect(page.locator('.case h2')).toHaveText(await second.locator('b').innerText());
  await expect(page.locator('.case')).toBeFocused();
  // The question at the top is always about the dispute on show.
  await expect(page.locator('.nextstep')).toContainText(await second.locator('b').innerText());
  await first.click();
  await expect(page.locator('.case h2')).toHaveText(await first.locator('b').innerText());
  await expect(page.locator('.nextstep')).toContainText(await first.locator('b').innerText());
});

for (const [width, height] of [[360, 740], [830, 910], [1366, 768], [1920, 1080]] as const) {
  test(`after the last answer, the next step is in view at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openSample(page, 2);
    const yes = page.locator('.pick.dispute');
    for (let i = 0; i < await yes.count(); i++) {
      await yes.nth(i).click();
      const next = page.getByRole('button', { name: i < 2 ? `Confirm ${2 - i} more` : 'Next: read and send 3 letters' });
      await expect(next).toBeInViewport({ ratio: 1 });
      // The two choices sit side by side.
      if (i < 2) expect((await next.boundingBox())!.y).toBe((await page.getByRole('button', { name: /^Skip to my/ }).boundingBox())!.y);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByRole('button', { name: 'Next: read and send 3 letters' })).toBeInViewport({ ratio: 1 });
    await fits(page);
  });
}
