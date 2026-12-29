import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://localhost:8787';

export default defineConfig({
  testDir: 'e2e',
  // Tests in one file also run side by side, because whole fights take long.
  fullyParallel: true,
  globalSetup: './e2e/setup.ts',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'mobile', use: devices['Pixel 7'] },
    { name: 'desktop', use: devices['Desktop Chrome'] },
    // Shared links are opened in every browser, so only those tests run in the others too.
    { name: 'firefox', use: devices['Desktop Firefox'], testMatch: 'sharing.spec.ts' },
    { name: 'webkit', use: devices['iPhone 15'], testMatch: 'sharing.spec.ts' },
  ],
  webServer: {
    command: 'pnpm preview',
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
