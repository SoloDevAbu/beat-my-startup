import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { openDraft, signInByEmail } from './maker.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a maker edits a draft, signs in, publishes it and deletes it', async ({ page }) => {
  const slug = await openDraft(page);
  await page.getByLabel('Boss name').fill('The Browser Boss');
  await button(page, 'Add a joke').click();
  await page.getByLabel('Joke 4').fill('   ');
  await button(page, 'Save').click();
  await expect(page.getByRole('alert')).toHaveText('Joke 4: Write something here');
  await page.getByLabel('Joke 4').fill('One more joke.');
  await checkPage(page, 'editor');

  await button(page, 'Sign in to publish').click();
  const email = `${slug}@example.com`;
  await signInByEmail(page, email);
  await expect(page.getByLabel('Joke 4')).toHaveValue('One more joke.');

  // The check itself needs a website that shows the tag, so it is tested without a browser.
  await expect(
    page.getByText(/<meta name="beat-my-startup" content="[0-9a-f]{32}">/),
  ).toBeVisible();
  await checkPage(page, 'prove-your-site');

  await button(page, 'Publish').click();
  await expect(page.getByRole('status')).toHaveText('Your boss is live. Go and share it!');
  await page.goto(`/g/${slug}`);
  await expect(page.getByRole('heading', { name: 'The Browser Boss' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByText('1 of 3 published')).toBeVisible();
  await checkPage(page, 'dashboard-with-a-boss');

  await page.getByRole('link', { name: 'The Browser Boss' }).click();
  page.once('dialog', (dialog) => dialog.dismiss());
  await button(page, 'Delete this boss').click();
  await expect(page.getByLabel('Boss name')).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await button(page, 'Delete this boss').click();
  await expect(page.getByText('Nobody to fight yet.')).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await button(page, 'Delete my account').click();
  await expect(page.getByLabel('Your website')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Save your boss' })).toBeVisible();
});

test('a maker tries a boss before anyone else can see it', async ({ page }) => {
  test.setTimeout(75_000);
  await openDraft(page);
  await page.getByLabel('Boss name').fill('Not Saved Yet');
  const saved: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/plays')) saved.push(request.url());
  });
  await button(page, 'Try the fight').click();
  await expect(button(page, 'Back to training')).toBeFocused();
  await expect(button(page, 'Fight!')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('.stage').getByText('Not Saved Yet')).toBeVisible();
  await checkPage(page, 'editor-test-fight');
  await button(page, 'Fight!').click();
  // Nobody steers, so the boss wins.
  await expect(page.getByRole('heading', { name: 'You lost' })).toBeVisible({ timeout: 45_000 });
  await expect(button(page, 'Dare a friend')).toBeHidden();
  expect(saved).toEqual([]);
  await button(page, 'Back to training').click();
  await expect(button(page, 'Try the fight')).toBeFocused();

  // A link must not throw away what the maker typed.
  const pricing = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Pricing' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await pricing.click();
  await expect(page.getByLabel('Boss name')).toHaveValue('Not Saved Yet');
  page.once('dialog', (dialog) => dialog.accept());
  await pricing.click();
  await expect(page).toHaveURL('/pricing');
});

test('the editor never loses what a maker typed', async ({ page, context }) => {
  const slug = await openDraft(page);

  // Typing while a save is still running.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/my/games/*', async (route) => {
    await held;
    await route.continue();
  });
  await page.getByLabel('Boss name').fill('First name');
  await button(page, 'Save').click();
  await page.getByLabel('Title', { exact: true }).fill('Typed during the save');
  release();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Typed during the save');
  await page.unroute('**/api/my/games/*');

  // A change in another tab.
  const other = await context.newPage();
  await other.goto(`/edit/${slug}`);
  await other.getByLabel('Boss name').fill('From another tab');
  await button(other, 'Save').click();
  await expect(other.getByRole('status')).toHaveText('Saved.');
  await button(page, 'Save').click();
  await expect(page.getByRole('alert')).toContainText('changed somewhere else');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Typed during the save');
  await button(page, 'Keep my version').click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  await page.reload();
  await expect(page.getByLabel('Boss name')).toHaveValue('First name');

  // Choosing another attack with the keyboard must not throw the maker out of the list.
  const attack = page.getByLabel('Attack 1', { exact: true });
  await attack.focus();
  await attack.selectOption('homing');
  await expect(attack).toBeFocused();
});
