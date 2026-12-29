import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** Saves a screenshot and fails on serious accessibility problems. */
async function checkPage(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
  const { violations } = await new AxeBuilder({ page }).exclude('canvas').analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

// The full fight is added here together with the game in Phase 2.
test('a visitor can open the demo boss from the home page', async ({ page }) => {
  await page.goto('/');
  await checkPage(page, 'home');
  await page.getByRole('link', { name: 'Meet the demo boss' }).click();
  await expect(page.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await checkPage(page, 'demo');
});

test('a wrong link shows a friendly message', async ({ page }) => {
  await page.goto('/g/no-such-boss');
  await expect(page.getByRole('alert')).toHaveText('This game does not exist.');
  await checkPage(page, 'missing-game');
});

test('a maker can sign in with a link from an email, and out again', async ({ page }, info) => {
  const email = `${info.project.name}@example.com`;
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Save your boss' })).toBeVisible();
  await checkPage(page, 'login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  await page.goto('/api/dev/inbox');
  const message = page.getByRole('article').filter({ hasText: email });
  await message.getByRole('link').first().click();
  await checkPage(page, 'confirm-login');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  await checkPage(page, 'dashboard');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Beat My Startup' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Save your boss' })).toBeVisible();
});
