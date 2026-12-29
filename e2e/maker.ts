import { expect, type Page } from '@playwright/test';

/** Makes a draft that belongs to this browser. "taskly.example" exists only with fake services. */
export async function openDraft(page: Page) {
  const response = await page.request.post('/api/games', { data: { url: 'taskly.example' } });
  const { slug } = await response.json();
  await page.goto(`/edit/${slug}`);
  await expect(page.getByLabel('Boss name')).toHaveValue('The Deadline');
  return String(slug);
}

/** Starts on the login page and ends on the page that was asked for before it. */
export async function signInByEmail(page: Page, email: string) {
  // Every test is its own visitor. As one visitor, they would reach the login limit together.
  const ip = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`;
  await page.route('**/api/auth/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'cf-connecting-ip': ip } }),
  );
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.goto('/api/dev/inbox');
  const message = page.getByRole('article').filter({ hasText: email });
  await message.getByRole('link').first().click();
  await page.getByRole('link', { name: 'Sign in' }).click();
}
