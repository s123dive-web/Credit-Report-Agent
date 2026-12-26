import { answerAll, expect, expected, fits, openSample, results, shot, test, tour, wrong, sendAll } from './helpers';

// CSS sizes. The two foldable sizes are close to an OnePlus Open, not measured on one.
const SCREENS = {
  'small phone': [320, 568], 'Android phone': [412, 915], 'iPhone': [390, 844], 'phone on its side': [844, 390],
  'foldable, closed': [411, 930], 'foldable, open': [830, 910], 'foldable, open, small text': [980, 850], 'tablet': [820, 1180], 'tablet on its side': [1180, 820],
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

test('Home has no empty block between its sections, and an answer there moves nothing', async ({ page }) => {
  for (const [width, height] of [[360, 740], [830, 910], [980, 850], [1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.reload();
    // From the last thing in a band to the edge of that band.
    const empty = await page.locator('.home .band').evaluateAll((bands) => bands.map((band) => {
      const last = Math.max(...[...band.querySelectorAll('p, li, button, label, figure, dd')].map((e) => e.getBoundingClientRect().bottom));
      return Math.round(band.getBoundingClientRect().bottom - last);
    }));
    expect(Math.max(...empty), `${width}: ${empty.join(', ')}`).toBeLessThanOrEqual(64);
    const card = page.locator('.example .entry');
    // Its place on the page, because reaching the button may scroll a small screen.
    const place = () => card.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height].map(Math.round); });
    const before = await place();
    await card.getByRole('button').first().click();
    await expect(page.locator('.after-entry')).toBeVisible();
    expect(await place(), String(width)).toEqual(before);
  }
});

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
  test(`the next step is at the top, and answering moves nothing, at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openSample(page, 2);
    const bar = page.getByTestId('nextbar');
    // On the first screen, before any scrolling.
    await expect(bar.getByRole('button', { name: 'Confirm 3 findings' })).toBeInViewport({ ratio: 1 });
    await expect(bar).toContainText('0 of 3 answered');
    for (let i = 0; i < 3; i++) {
      await bar.locator('.primary').click();
      const yes = page.locator('.finding[data-state=open] .pick.dispute').first();
      const key = await yes.locator('xpath=ancestor::*[@data-testid][1]').getAttribute('data-testid');
      const card = page.getByTestId(key!);
      await expect(card).toBeInViewport();
      const top = async () => [(await card.boundingBox())!.y, (await bar.boundingBox())!.y, (await bar.boundingBox())!.height];
      const before = await top();
      await yes.click();
      await expect(bar.locator('.primary')).toHaveText(i < 2 ? `Confirm ${2 - i} more` : 'Read and send 3 letters');
      await expect(bar.locator('.primary')).toBeInViewport({ ratio: 1 });
      expect(await top()).toEqual(before);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect((await bar.boundingBox())!.y).toBe(0);
    await expect(bar).toContainText('All answered. 3 letters are ready.');
    await fits(page);
  });
}
