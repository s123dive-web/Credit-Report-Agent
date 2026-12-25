// `npm run letters:samples`: words the sample letters with the real AI, once, for you to review and commit.
// Reads the key from your shell. Goes through the same masking, backend checks and browser checks as an upload.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const OUT = 'src/data/sample-letters.json';
if (!process.env.AI_API_KEY || !process.env.AI_MODEL) {
  console.error('Set AI_API_KEY and AI_MODEL in this terminal first. See README.md.');
  process.exit(1);
}
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const letters = JSON.parse(readFileSync(OUT, 'utf8'));
let failed = 0;
try {
  const [{ wordLetter }, flow, samples, { run }, { writeLetter }] = await Promise.all([
    '/src/ai/client.ts', '/src/core/flow.ts', '/src/data/samples.ts', '/api/_lib/handler.ts', '/api/_lib/tasks.ts',
  ].map((m) => vite.ssrLoadModule(m)));
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) => (url === '/api/write-letter'
    ? run('writeLetter', writeLetter, new Request('https://local.example/api/write-letter', {
        ...init, headers: { ...init.headers, origin: 'https://local.example' } }), { env: process.env })
    : real(url, init));
  for (const id of samples.SAMPLE_IDS) {
    const p = { report: samples.sampleReport(id), input: samples.sampleInput(id), answers: { details: 'no', yours: 'no' }, months: {}, aiNotes: {} };
    for (const { key, flag } of flow.analyse(p).flags) p.answers[key] ??= flow.disputeAnswer(flag.error_type);
    const { flags, enquiries } = flow.analyse(p);
    const who = { visitor: crypto.randomUUID(), run: crypto.randomUUID() };
    for (const { key, flag } of flags.filter((f) => f.state === 'disputed' && f.flag.account)) {
      const w = await wordLetter({ report: p.report, flag, input: p.input, months: null, enquiries, today: samples.DEMO_DAY }, who,
        new AbortController().signal).catch(() => null);
      if (w) letters[`${id}:${key}`] = w;
      else failed++;
      console.log(`${id}:${key} ${w ? 'written' : 'failed, the template stays'}`);
    }
  }
  writeFileSync(OUT, `${JSON.stringify(letters, null, 2)}\n`);
  console.log(`Saved to ${OUT}. Read every letter before you commit it.`);
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
