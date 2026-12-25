import { defineConfig } from '@playwright/test';

// Owner only: runs the real upload path against the real AI service, with the key from your shell.
export default defineConfig({
  testDir: 'tests/live',
  workers: 1,
  timeout: 180_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4174', viewport: { width: 360, height: 740 } },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 4174 --strictPort', url: 'http://127.0.0.1:4174',
    reuseExistingServer: false, stdout: 'pipe',
  },
});
