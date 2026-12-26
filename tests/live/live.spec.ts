// `npm run verify:live`: the five sample PDFs through the real backend and the real AI service.
import { answerFromKey, asKey, expect, expected, file, results, test } from '../browser/helpers';

test.beforeAll(() => {
  if (!process.env.AI_API_KEY || !process.env.AI_MODEL) {
    throw new Error('Set AI_API_KEY and AI_MODEL in this terminal first. See "Check it with your own key" in README.md.');
  }
});

for (const id of [1, 2, 3, 4, 5]) {
  test(`sample ${id} through the real AI service`, async ({ page }) => {
    const calls: string[] = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/')) calls.push(`${new URL(r.url()).pathname} ${r.status()}`);
    });
    await page.clock.setFixedTime(new Date('2026-12-26T09:00:00+05:30'));
    await page.goto('/#/upload');
    await page.locator('input[type=file]').setInputFiles(file(id, 'pdf'));
    // Opens the report, or the read check first when the AI filled a field.
    const check = page.getByRole('button', { name: 'Yes, that looks right' });
    await expect(check.or(page.getByTestId('verdict'))).toBeVisible({ timeout: 150_000 });
    await expect(page.getByText(/smart reading/i), 'every AI call for this report worked').toHaveCount(0);
    if (await check.isVisible()) await check.click();
    if (id === 5) {
      await expect(page.getByTestId('stale')).toBeVisible();
      await expect(page.locator('[data-state="wrong"]')).toHaveCount(0);
    } else {
      await answerFromKey(page, id);
      expect(asKey(id, await results(page))).toEqual(expected(id));
      for (const key of expected(id).filter((k) => !k.startsWith('details:'))) {
        const row = page.locator('[data-testid^="result-"]').filter({ has: page.getByRole('button', { name: 'Read and send' }) });
        const shown = (await results(page)).find((x) => asKey(id, [x])[0] === key)!;
        await row.and(page.getByTestId(`result-${shown}`)).getByRole('button', { name: 'Read and send' }).click();
        const letter = page.getByTestId('letter').first();
        await expect(letter).toBeVisible({ timeout: 70_000 });
        await expect(letter).not.toHaveValue(/\[[A-Z]+/);
        await expect(page.getByText('This letter uses my standard wording'), `${key} was worded by the AI`).toHaveCount(0);
        await page.goto('/#/result');
      }
    }
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((c) => !c.endsWith(' 200'))).toEqual([]);
  });
}
