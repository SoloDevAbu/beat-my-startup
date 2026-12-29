import { expect, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

test('a visitor can open the demo boss from the home page', async ({ page }) => {
  await page.goto('/');
  await checkPage(page, 'home');
  await page.getByRole('link', { name: 'Meet the demo boss' }).click();
  await expect(page.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fight!' })).toBeEnabled();
  await checkPage(page, 'demo');
});

test('a visitor plays a whole fight and can start the next one at once', async ({ page }, info) => {
  test.setTimeout(75_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/g/demo');
  await page.getByRole('button', { name: 'Fight!' }).click();
  await expect(page.locator('.stage-screen')).toBeHidden();
  await page.waitForTimeout(2_500);
  await page.screenshot({ path: info.outputPath('fight.png') });

  // Muting works during the fight, and the choice is remembered.
  const mute = page.getByRole('button', { name: 'Mute' });
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('m');
  await expect(mute).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('m');
  expect(await page.evaluate(() => localStorage.getItem('muted'))).toBe('yes');

  // Nobody dodges here, so the boss wins.
  await expect(page.getByRole('heading', { name: 'You lost' })).toBeVisible({ timeout: 45_000 });
  await checkPage(page, 'lost');

  const again = page.getByRole('button', { name: 'One more try' });
  // Measured inside the page, so that a slow test machine does not count.
  const restart = await again.evaluate(async (button: HTMLButtonElement) => {
    const from = performance.now();
    button.click();
    while (button.isConnected) await new Promise(requestAnimationFrame);
    return performance.now() - from;
  });
  expect(restart).toBeLessThan(1_000);
  expect(errors).toEqual([]);
});

test('a wrong link shows a friendly message', async ({ page }) => {
  await page.goto('/g/no-such-boss');
  await expect(page.getByRole('alert')).toHaveText('This game does not exist.');
  await checkPage(page, 'missing-game');
});

test('a maker can sign in with a link from an email, and out again', async ({ page }) => {
  // A new address each time, because one address gets only a few links an hour.
  const email = `${crypto.randomUUID()}@example.com`;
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
