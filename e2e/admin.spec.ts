import { expect, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { signInByEmail } from './maker.ts';

test('someone asks to remove a site, and an admin finds the game', async ({ page }) => {
  const reason = `Please remove it, ${crypto.randomUUID()}`;
  const admin = `admin+${crypto.randomUUID()}@example.com`;
  // A game of its own, because hiding the demo boss would break the tests beside this one.
  const site = `t${crypto.randomUUID()}.example`;
  const created = await page.request.post('/api/games', { data: { url: site } });
  const { slug } = await created.json();
  await page.goto(`/remove?url=${site}/pricing`);
  await checkPage(page, 'remove-my-site');
  await page.getByLabel('Your email').fill('owner@example.com');
  await page.getByLabel('Anything we should know').fill(reason);
  await page.getByRole('button', { name: 'Ask for removal' }).click();
  await expect(page.getByRole('heading', { name: 'We got your request' })).toBeVisible();

  await page.goto('/admin');
  await expect(page.getByRole('alert')).toHaveText('There is nothing here.');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await signInByEmail(page, admin);

  const request = page.getByRole('listitem').filter({ hasText: reason });
  await expect(request).toBeVisible();
  await checkPage(page, 'admin');
  await request.getByRole('button', { name: 'Find the game' }).click();
  await expect(page.getByLabel('Game link or website')).toHaveValue(`${site}/pricing`);
  await expect(page.getByRole('status')).toBeFocused();
  await expect(page.getByRole('status')).toHaveText(`1 found for ${site}/pricing.`);
  await page.getByRole('button', { name: `Hide ${slug}` }).click();
  await expect(page.getByRole('status')).toHaveText(new RegExp(`^${slug} is hidden\\.`));
  await page.getByRole('button', { name: `Restore ${slug}` }).click();
  await expect(page.getByRole('status')).toHaveText(new RegExp(`^${slug} is no longer hidden\\.`));
  await request.getByRole('button', { name: 'Mark as done' }).click();
  await expect(request).toHaveCount(0);
});
