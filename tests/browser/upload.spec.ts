import { run } from '../../api/_lib/handler';
import { readRepair, review, writeLetter } from '../../api/_lib/tasks';
import { fakeAi } from '../fake-ai';
import { answerFromKey, asKey, expect, expected, file, results, sample, shot, test, type Page } from './helpers';

const pdf = (id: number) => file(id, 'pdf');

/** Sends the page's API calls into the real backend code, with a stand-in AI behind it. */
async function backend(page: Page, broken = false) {
  const bodies: string[] = [];
  await page.route('**/api/*', async (route) => {
    const r = route.request();
    bodies.push(r.postData() ?? '');
    if (broken) return route.fulfill({ status: 502, json: { error: { code: 'ai_failed' } } });
    const request = new Request(r.url(), { method: r.method(), headers: { ...await r.allHeaders(), 'content-length': '' }, body: r.postData() });
    const deps = { env: {}, providers: [fakeAi], store: async (c: unknown[]) => c.map(() => 1) };
    const path = new URL(r.url()).pathname;
    const reply = path === '/api/read-repair' ? await run('readRepair', readRepair, request, deps)
      : path === '/api/review' ? await run('review', review, request, deps)
        : await run('writeLetter', writeLetter, request, deps);
    expect(reply.status, `${path} accepted the page's request`).toBe(200);
    await route.fulfill({ status: reply.status, contentType: 'application/json', body: await reply.text() });
  });
  return bodies;
}
const choose = (page: Page, chosen: string | { name: string; mimeType: string; buffer: Buffer }) =>
  page.locator('input[type=file]').setInputFiles(chosen);
async function upload(page: Page, path: string) {
  // The samples are dated December 2026, so the browser's clock is set to the demo day.
  await page.clock.setFixedTime(new Date('2026-12-26T09:00:00+05:30'));
  await page.goto('/#/upload');
  await choose(page, path);
}
for (const id of [1, 2, 3, 4]) {
  test(`3. and 9. uploading sample ${id} finds the same errors and sends nothing personal`, async ({ page }) => {
    const bodies = await backend(page);
    await upload(page, pdf(id));
    await answerFromKey(page, id);
    expect(asKey(id, await results(page))).toEqual(expected(id));
    await page.getByRole('button', { name: 'Read and send' }).first().click();
    await expect(page.getByTestId('letter').first()).toHaveValue(id === 4 ? /./ : /I have checked this entry and it does not match/);
    await expect(page.getByTestId('letter').first()).not.toHaveValue(/\[[A-Z]+/);
    if (id === 1) await shot(page, '14-uploaded-letter');

    const { personal, contact, accounts } = sample(id);
    const secrets = [personal.name!, ...personal.name!.split(' ').filter((w) => w.length > 2), personal.date_of_birth!,
      ...personal.identification.map((x) => x.number!), ...contact.addresses.map((a) => a.address!),
      ...contact.telephones.map((x) => x.number!), ...contact.emails, ...accounts.map((a) => a.account_number!)];
    expect(bodies.length).toBeGreaterThanOrEqual(accounts.length);
    for (const body of bodies) for (const s of secrets) expect(body.toUpperCase()).not.toContain(s.toUpperCase());
    // One entry a call, and never the personal, contact or employment sections.
    for (const body of bodies) {
      expect(new Set(accounts.map((a) => a.member_name!).filter((m) => body.includes(m))).size).toBeLessThanOrEqual(1);
      expect(body).not.toMatch(/occupation|telephone|identification/i);
    }
    // Nothing of the report is kept for good (O2.4).
    const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    for (const s of secrets) expect(kept.toUpperCase()).not.toContain(s.toUpperCase());
  });
}

test('3. uploading sample 5 finds nothing and says the report is too old', async ({ page }) => {
  await backend(page);
  await upload(page, pdf(5));
  await expect(page.getByTestId('verdict')).toContainText('fine');
  await expect(page.locator('[data-state="wrong"], [data-state="ask"]')).toHaveCount(0);
  await expect(page.getByTestId('stale')).toContainText('107 days old');
});

test('4. with the backend failing, the rules and the template letters carry on', async ({ page }) => {
  await backend(page, true);
  await upload(page, pdf(1));
  await expect(page.getByText('The smart reading is unavailable right now, so I used my built-in rules.')).toBeVisible();
  await answerFromKey(page, 1);
  expect(asKey(1, await results(page))).toEqual(expected(1));
  await page.getByTestId('result-A1:balance_after_closure').getByRole('button', { name: 'Read and send' }).click();
  await expect(page.getByTestId('letter').first()).toHaveValue(/should not carry a balance/);
});

test('4. with no backend at all, an upload still works', async ({ page, context }) => {
  await context.route('**/api/*', (route) => route.abort());
  await upload(page, pdf(2));
  await expect(page.getByText('The smart reading is unavailable right now')).toBeVisible({ timeout: 15_000 });
  await answerFromKey(page, 2);
  expect(asKey(2, await results(page))).toEqual(expected(2));
});

test('5. each kind of bad file gets its own plain message', async ({ page }) => {
  await page.goto('/#/upload');
  const error = page.getByTestId('upload-error');
  const named = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/pdf', buffer });
  await choose(page, named('notes.pdf', Buffer.from('just some text')));
  await expect(error).toHaveText(/not a PDF/);
  await shot(page, '15-upload-error');
  await choose(page, named('huge.pdf', Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(10 * 1024 * 1024 + 1)])));
  await expect(error).toHaveText(/larger than 10 MB/);
  await choose(page, 'tests/fixtures/no-text.pdf');
  await expect(error).toHaveText(/scan or a photo/);
  await choose(page, 'tests/fixtures/electricity-bill.pdf');
  await expect(error).toHaveText(/does not look like a credit report/);
  await choose(page, 'tests/fixtures/other-bureau.pdf');
  await expect(error).toHaveText(/report from Experian. Only CIBIL reports are supported/);
  await choose(page, named('broken.pdf', Buffer.from('%PDF-1.7 broken')));
  await expect(error).toHaveText(/damaged/);
  await page.getByRole('button', { name: 'Try with a sample report' }).click();
  await expect(page.getByTestId('verdict')).toBeVisible();
});

test('a report can be dropped on the page', async ({ page }) => {
  await page.goto('./#/upload');
  const data = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(['not a pdf'], 'notes.pdf', { type: 'application/pdf' }));
    return d;
  });
  await page.locator('.drop').dispatchEvent('dragover', { dataTransfer: data });
  await expect(page.locator('.drop')).toHaveClass(/over/);
  await page.locator('.drop').dispatchEvent('drop', { dataTransfer: data });
  await expect(page.getByTestId('upload-error')).toContainText('not a PDF');
});

test('a locked PDF asks for its password here, and the password goes nowhere', async ({ page }) => {
  const bodies = await backend(page);
  await upload(page, 'tests/fixtures/locked-sample-1.pdf');
  await expect(page.getByLabel('PDF password')).toBeFocused();
  await page.getByLabel('PDF password').fill('wrong-one');
  await page.getByRole('button', { name: 'Open the PDF' }).click();
  await expect(page.getByRole('alert')).toHaveText(/did not open the file/);
  await shot(page, '16-password');
  await page.getByLabel('PDF password').fill('test1234');
  await page.getByRole('button', { name: 'Open the PDF' }).click();
  await expect(page.getByText('I read 3 loans and 1 card from your PDF.')).toBeVisible();
  expect(bodies.join()).not.toMatch(/wrong-one|test1234/);
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toMatch(/wrong-one|test1234/);
});

test('a slow AI service shows progress, and can be skipped or cancelled', async ({ page }) => {
  await page.route('**/api/*', () => { /* never answers */ });
  await upload(page, pdf(1));
  await expect(page.getByText('Checking entry 1 of 4')).toBeVisible();
  await expect(page.locator('.pages li')).toHaveCount(4);
  await shot(page, '13-upload-progress');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Stopped. Nothing was kept.')).toBeVisible();
  await choose(page, pdf(1));
  await page.getByRole('button', { name: 'Carry on without the AI service' }).click();
  await expect(page.getByText('I read 3 loans and 1 card from your PDF.')).toBeVisible();
});

test('from Home, choosing the file is the only step before the report', async ({ page }) => {
  await backend(page);
  await page.clock.setFixedTime(new Date('2026-12-26T09:00:00+05:30'));
  await page.goto('/');
  // What happens to the report is said beside the button that opens the file picker.
  await expect(page.locator('.pitch').getByText("We don't store your credit report.")).toBeVisible();
  const picker = page.waitForEvent('filechooser');
  await page.getByLabel('Upload my report').click();
  await (await picker).setFiles(pdf(1));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 of 4 accounts need a look');
  // What was read is said on the report, and can be put right from there.
  await expect(page.getByText('I read 3 loans and 1 card from your PDF.')).toBeVisible();
  await page.getByRole('button', { name: 'Missing or wrong? Correct it' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^I found 3 loans and 1 card/);
  await page.getByRole('button', { name: 'Yes, that looks right' }).click();
  await expect(page.getByTestId('verdict')).toBeVisible();
});

test('a wrong file chosen on Home gets its message, with the next try one tap away', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Upload my report').setInputFiles('tests/fixtures/electricity-bill.pdf');
  await expect(page.getByTestId('upload-error')).toHaveText(/does not look like a credit report/);
  await expect(page.getByText('Choose another file')).toBeInViewport();
});

test('a report with a field I could not read stops at the read check', async ({ page }) => {
  await backend(page, true);
  await upload(page, 'tests/fixtures/unread-field.pdf');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^I found 3 loans and 1 card/);
  await expect(page.getByText('I could not read: Date Closed')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, that looks right' }).click();
  await expect(page.getByTestId('verdict')).toBeVisible();
});

test('what the AI noticed is shown in Hindi as the fields to compare, never as an English sentence', async ({ page }) => {
  const reason = 'The current balance does not fit the sanctioned amount.';
  await page.route('**/api/*', (route) => route.fulfill({ json: route.request().url().includes('/api/review')
    ? { items: [{ topic: 'amounts', reason, fields: ['current_balance', 'sanctioned_amount'] }] } : { error: { code: 'ai_failed' } },
  status: route.request().url().includes('/api/review') ? 200 : 502 }));
  await upload(page, pdf(1));
  await expect(page.getByTestId('verdict')).toBeVisible();
  await expect(page.getByText(`Please check this: ${reason}`).first()).toBeVisible();
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByText(reason)).toHaveCount(0);
  await expect(page.getByText(/^इन्हें अपने रिकॉर्ड से मिलाएँ: .+, .+।$/).first()).toBeVisible();
  await page.goto('/#/result');
  await expect(page.getByText(/इन्हें अपने रिकॉर्ड से मिलाएँ/).first()).toBeVisible();
  await expect(page.getByText(reason)).toHaveCount(0);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByText(reason).first()).toBeVisible();
});
