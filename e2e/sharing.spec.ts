import { expect, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

test('a shared link shows its preview without scripts', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/g/demo');
  await expect(page.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await expect(page).toHaveTitle('Can you beat The Deadline? | Beat My Startup');

  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(image).toContain(`${baseURL}/api/games/demo/card.png`);
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<body style="margin:0"><img alt="Preview" src="${image}"></body>`);
  const size = () =>
    page.getByAltText('Preview').evaluate((img: HTMLImageElement) => img.naturalWidth);
  await expect.poll(size).toBe(1200);
  await page.screenshot({ path: test.info().outputPath('preview.png') });
  await context.close();
});

test('the web app takes over a shared page without loading the game again', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => calls.push(new URL(request.url()).pathname));
  await page.goto('/g/demo');
  // Only the web app shows the list of attacks.
  await expect(page.getByText('Overdue tasks', { exact: true })).toBeVisible();
  expect(calls).not.toContain('/api/games/demo');
  await checkPage(page, 'shared-game');
});
