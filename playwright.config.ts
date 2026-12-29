import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://localhost:8787';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/drafts.ts',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'mobile', use: devices['Pixel 7'] },
    { name: 'desktop', use: devices['Desktop Chrome'] },
  ],
  webServer: {
    command: 'pnpm preview',
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
