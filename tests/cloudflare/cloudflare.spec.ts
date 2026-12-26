// The Cloudflare version end to end: the built site, the Worker and the counters, with a stand-in AI.
import { answerFromKey, asKey, expect, expected, file, results, test } from '../browser/helpers';

const letter = (extra: object = {}) => ({
  visitor: crypto.randomUUID(), run: crypto.randomUUID(), error: 'closed_still_open', months: [],
  facts: [{ field: 'member_name', value: 'KONKAN FINANCE LTD' }], ...extra,
});
const same = (baseURL: string) => ({ origin: baseURL, 'sec-fetch-site': 'same-origin' });

for (const id of [1, 2, 3, 4]) {
  test(`uploading sample ${id} finds the same errors, and the AI answers every call`, async ({ page }) => {
    const calls: string[] = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/')) calls.push(`${new URL(r.url()).pathname} ${r.status()}`);
    });
    await page.clock.setFixedTime(new Date('2026-12-26T09:00:00+05:30'));
    await page.goto('/#/upload');
    await page.locator('input[type=file]').setInputFiles(file(id, 'pdf'));
    await answerFromKey(page, id);
    expect(asKey(id, await results(page))).toEqual(expected(id));
    await page.getByRole('button', { name: 'Read and send' }).first().click();
    await expect(page.getByTestId('letter').first()).toHaveValue(id === 4 ? /./ : /I have checked this entry and it does not match/);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((c) => !c.endsWith(' 200'))).toEqual([]);
  });
}

test('the AI fills a field I could not read, and the borrower checks it', async ({ page }) => {
  await page.goto('/#/upload');
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/unread-field.pdf');
  await expect(page.getByText(/Filled by the AI service, please check/).first()).toBeVisible();
});

test('the page says its text goes to an AI service', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText("We don't store your credit report. Its text is sent to an AI service with your personal details hidden.")).toBeVisible();
});

test('every reply carries the security headers, and nothing else is served', async ({ request }) => {
  const page = await request.get('/');
  const script = /assets\/index-[\w-]+\.js/.exec(await page.text())![0];
  const asset = await request.get(`/${script}`);
  expect(asset.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  expect(page.headers()['cache-control']).toMatch(/max-age=0|no-cache/);
  const replies = [page, asset, await request.get('/none'), await request.get('/api/other'), await request.get('/api/review')];
  expect(replies.map((r) => r.status())).toEqual([200, 200, 404, 404, 405]);
  for (const r of replies) {
    expect(r.headers()['content-security-policy']).toMatch("frame-ancestors 'none'");
    expect(r.headers()['x-frame-options']).toBe('DENY');
  }
  for (const p of ['/_headers', '/wrangler.jsonc', '/worker.ts', '/package.json']) expect((await request.get(p)).status(), p).toBe(404);
});

test('the tasks pass through the same checks as on any other host', async ({ request, baseURL }) => {
  const post = (data: unknown, headers: Record<string, string> = same(baseURL!)) => request.post('/api/write-letter', { data, headers });
  expect((await post(letter())).status()).toBe(200);
  expect((await post(letter(), { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })).status()).toBe(403);
  expect((await post({ ...letter(), prompt: 'hello' })).status()).toBe(400);
  expect((await post(letter({ facts: [{ field: 'member_name', value: 'a@b.example' }] }))).status()).toBe(400);
  expect((await post({ x: 'y'.repeat(30_000) })).status()).toBe(413);
});

test('one visitor gets five reports a day, counted in the database', async ({ request, baseURL }) => {
  const visitor = crypto.randomUUID();
  const post = (run: string) => request.post('/api/write-letter', { data: letter({ visitor, run }), headers: same(baseURL!) });
  const runs = Array.from({ length: 6 }, () => crypto.randomUUID());
  const statuses: number[] = [];
  for (const run of [...runs, runs[0]!]) statuses.push((await post(run)).status());
  expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
  expect(statuses[5]).toBe(429);
});

test("when the day's free allowance is used up, the app is told to stop asking", async ({ request, baseURL }) => {
  const r = await request.post('/api/write-letter', {
    data: letter({ facts: [{ field: 'member_name', value: 'USED UP BANK' }] }), headers: same(baseURL!) });
  expect([r.status(), await r.json()]).toEqual([429, { error: { code: 'limit' } }]);
});
