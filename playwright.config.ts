import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Fresh for each run, so the daily counters start at nothing.
const CLOUDFLARE_STATE = join(tmpdir(), `cloudflare-test-${process.pid}`);
const PAGES_PATH = '/Credit-Report-Agent/';

// Runs against all three production builds (`npm run verify` builds first), at phone width.
export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { viewport: { width: 360, height: 740 } },
  projects: [
    { name: 'server', testDir: 'tests/browser', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'cloudflare', testDir: 'tests/cloudflare', use: { baseURL: 'http://127.0.0.1:4177' } },
    { name: 'pages', testDir: 'tests/pages', use: { baseURL: `http://127.0.0.1:4175${PAGES_PATH}` } },
  ],
  // The real server, with the AI off: a key in your shell must never be spent by these tests.
  webServer: [
    { command: 'npm start', url: 'http://127.0.0.1:4173', reuseExistingServer: false, env: { PORT: '4173', AI_ENABLED: 'false' } },
    // The Cloudflare build in Cloudflare's own local runtime, with a stand-in for the AI. No account is needed.
    { command: `npx wrangler dev --config tests/cloudflare/wrangler.jsonc --ip 127.0.0.1 --port 4177 --persist-to ${CLOUDFLARE_STATE}`,
      url: 'http://127.0.0.1:4177', reuseExistingServer: false, env: { WRANGLER_SEND_METRICS: 'false', CI: 'true' } },
    // The GitHub Pages build, under the same path as on GitHub, with no server behind it.
    { command: `npx vite preview --outDir dist-pages --base ${PAGES_PATH} --host 127.0.0.1 --port 4175 --strictPort`,
      url: `http://127.0.0.1:4175${PAGES_PATH}`, reuseExistingServer: false },
  ],
});
