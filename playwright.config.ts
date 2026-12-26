import { defineConfig } from '@playwright/test';

// Runs against the production build (`npm run verify` builds first), at phone width.
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 360, height: 740 } },
  // The real server, with the AI off: a key in your shell must never be spent by these tests.
  webServer: {
    command: 'npm start', url: 'http://127.0.0.1:4173', reuseExistingServer: false,
    env: { PORT: '4173', AI_ENABLED: 'false' },
  },
});
