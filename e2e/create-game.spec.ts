import { expect, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

test('a visitor turns a website into a boss they can edit', async ({ page }) => {
  await page.goto('/');
  // A made-up site that only exists with fake services.
  await page.getByLabel('Your website').fill('letterbird.example');
  await page.getByRole('button', { name: 'Make my boss' }).click();
  await expect(page).toHaveURL(/\/edit\/letterbird-[a-z0-9]{8}$/);
  await expect(page.getByLabel('Boss name')).toHaveValue('Spam Phantom');
});

test('a wrong address gives a clear message', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Your website').fill('http://localhost/admin');
  await page.getByRole('button', { name: 'Make my boss' }).click();
  await expect(page.getByRole('alert')).toHaveText('The address is not a public website.');
  await checkPage(page, 'create-error');
});
