import { expect, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

test('a visitor can play the demo on the home page and leave it', async ({ page }) => {
  await page.goto('/');
  await checkPage(page, 'home');
  await page.getByRole('button', { name: 'Fight The Deadline' }).click();
  const start = page.getByRole('button', { name: 'Fight!' });
  await expect(start).toBeEnabled();
  await checkPage(page, 'home-demo');
  await start.click();
  await expect(page.locator('.stage-screen')).toBeHidden();
  // The fight stays inside its box, so the rest of the page can still be reached.
  const box = await page.locator('.stage').boundingBox();
  expect(box?.height).toBeLessThan(page.viewportSize()?.height ?? 0);
  // Also on a phone that is held sideways: the way out must be on the screen.
  await page.setViewportSize({ width: 740, height: 360 });
  await expect(page.getByRole('button', { name: 'Leave the fight' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Leave the fight' }).click();
  await expect(page.getByRole('button', { name: 'Fight The Deadline' })).toBeFocused();
});

test('a visitor picks another demo boss', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Verb Kraken' }).check({ force: true });
  await page.getByRole('link', { name: 'Fight Verb Kraken' }).click();
  await expect(page.getByRole('heading', { name: 'Verb Kraken' })).toBeVisible();
  // A screen reader must notice the new page.
  await expect(page.locator('#content')).toBeFocused();
});

test('a visitor finds the puzzle for their kind of startup', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Sold-out show')).toBeVisible();
  await page.getByLabel('What do you make?').selectOption('crypto');
  await expect(page.getByText('Green candles')).toBeVisible();
  await page.getByRole('link', { name: 'Play this puzzle' }).click();
  await expect(page.getByRole('heading', { name: 'Crypto Merge' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play!' })).toBeEnabled({ timeout: 20_000 });
});

test('a link starts at the top of the page, also when it leads to the same page', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.getByRole('navigation', { name: 'More' });
  const atTop = () => expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await footer.getByRole('link', { name: 'Make a game' }).click();
  await atTop();
  await page.goBack();
  await footer.getByRole('link', { name: 'Privacy' }).click();
  await atTop();
  await expect(page.locator('#content')).toBeFocused();
});

test('the reading pages have their own title and preview, also without scripts', async ({
  page,
  request,
}) => {
  for (const [path, heading] of [
    ['/privacy', 'Privacy'],
    ['/terms', 'Terms'],
  ] as const) {
    expect(await (await request.get(path)).text()).toContain(
      `<meta property="og:title" content="${heading} | Beat My Startup" />`,
    );
    await page.goto('/');
    await page.getByRole('link', { name: heading }).click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeInViewport();
    await expect(page).toHaveTitle(`${heading} | Beat My Startup`);
    await expect(page.locator('#content')).toBeFocused();
    await checkPage(page, heading.toLowerCase());
  }
  const picture = await request.get('/preview.png');
  expect(picture.headers()['content-type']).toBe('image/png');
});

test('a visitor plays a whole fight and can start the next one at once', async ({ page }, info) => {
  test.setTimeout(75_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Such as a file that our own Content-Security-Policy blocks.
  page.on('console', (line) => line.type() === 'error' && errors.push(line.text()));
  await page.goto('/g/demo');
  await page.getByRole('button', { name: 'Fight!' }).click();
  await expect(page.locator('.stage-screen')).toBeHidden();
  await page.waitForTimeout(2_500);
  await page.screenshot({ path: info.outputPath('fight.png') });

  // Muting works during the fight, and the choice is remembered.
  const mute = page.getByRole('button', { name: 'Mute' });
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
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
  await expect(page.getByRole('heading', { name: 'Save your game' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Turn your startup into a game' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Save your game' })).toBeVisible();
});
