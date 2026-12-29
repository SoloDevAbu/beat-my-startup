import { expect, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

test('a visitor finds a boss to fight on the weekly pages', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Hardest bosses' }).click();
  await expect(page.getByRole('heading', { name: 'Hardest bosses' })).toBeVisible();
  await checkPage(page, 'leaderboard');
  await page.goto('/featured');
  const demo = page.getByRole('link', { name: 'The Deadline' });
  await expect(demo).toBeVisible();
  const picture = demo.locator('img');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
  await checkPage(page, 'featured');
  await demo.click();
  await expect(page.getByRole('button', { name: 'Fight!' })).toBeEnabled();
});

test('the hardest bosses keep their order and the sponsored label', async ({ page }) => {
  const boss = { revision: 1, productName: 'Acme', plays: 8 };
  const bosses = [
    { ...boss, slug: 'a', bossName: 'The Wall', sponsored: false, wins: 0, champion: null },
    {
      ...boss,
      slug: 'b',
      bossName: 'The Invoice',
      sponsored: true,
      wins: 2,
      champion: { name: 'Ada', score: 9_000 },
    },
  ];
  await page.route('**/api/weekly/hardest', (route) => route.fulfill({ json: { bosses } }));
  await page.goto('/leaderboard');
  const rows = page.getByRole('listitem');
  await expect(rows).toHaveText([
    'The Wall Beaten in 0% of 8 fights.',
    'The Invoice SponsoredBeaten in 25% of 8 fights. Best player: Ada, 9,000 points.',
  ]);
  await checkPage(page, 'hardest');
});
