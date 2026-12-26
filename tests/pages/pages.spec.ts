import { answerAll, answerFromKey, asKey, expect, expected, file, fits, openSample, results, test } from '../browser/helpers';

// The site as GitHub Pages serves it: under a path, with no server, no headers of ours and no AI.
// The shared `watch` fixture also fails these on any request outside that path.
let asked: string[] = [];
test.beforeEach(async ({ page }) => {
  asked = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || /\/api\//.test(r.url())) asked.push(`${r.method()} ${r.url()}`);
  });
  await page.clock.setFixedTime(new Date('2026-12-26T09:00:00+05:30'));
});
test.afterEach(() => expect(asked).toEqual([]));

for (const id of [1, 2, 3, 4]) {
  test(`uploading sample ${id} finds the same errors and sends nothing at all`, async ({ page }) => {
    await page.goto('./#/upload');
    await page.locator('input[type=file]').setInputFiles(file(id, 'pdf'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/needs? a look$/);
    await expect(page.getByText(/smart reading|AI service/)).toHaveCount(0);
    await answerFromKey(page, id);
    expect(asKey(id, await results(page))).toEqual(expected(id));
    await page.getByRole('button', { name: 'Read and send' }).first().click();
    await expect(page.getByTestId('letter').first()).toHaveValue(/\w{4}/);
    await expect(page.getByText(/smart reading|AI service/)).toHaveCount(0);
  });
}

test('the sample path works, and a refresh keeps the place', async ({ page }) => {
  await openSample(page, 1);
  await answerAll(page);
  expect(await results(page)).toEqual(expected(1));
  await page.reload();
  expect(await results(page)).toEqual(expected(1));
});

test('it says the report stays here, in both languages, and never claims an AI', async ({ page }) => {
  for (const path of ['./', './#/upload']) {
    await page.goto(path);
    await expect(page.getByText('Your credit report stays in this browser. This app does not send it anywhere.')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/\bAI\b/);
    await fits(page);
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await expect(page.getByText('यह ऐप उसे कहीं नहीं भेजता।')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/\bAI\b/);
    await page.getByRole('button', { name: 'English' }).click();
  }
});

test('the page carries its own security policy', async ({ browser, baseURL }) => {
  // Its own page: the shared one fails on the very violation this test causes.
  const page = await browser.newPage();
  const reply = await page.goto(baseURL!);
  expect(reply!.headers()['content-security-policy']).toBeUndefined();
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /default-src 'none'; script-src 'self'/);
  // Proof that it is in force, not just present.
  const blocked = await page.evaluate(() => new Promise((done) => {
    document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective), { once: true });
    const s = document.createElement('img');
    s.src = 'https://example.com/x.png';
    document.body.append(s);
  }));
  expect(blocked).toBe('img-src');
  await page.close();
});
