import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

/** Puts a copy of the demo boss in the local database, as a draft that this browser made. */
async function openDraft(page: Page) {
  const key = randomBytes(32).toString('hex');
  const slug = `draft-${key.slice(0, 12)}`;
  const hash = createHash('sha256').update(key).digest('hex');
  const sql = `INSERT INTO games
    (id, slug, site_url, site_key, config, maker_key_hash, created_at, updated_at)
    SELECT '${slug}', '${slug}', site_url, site_key, config, '${hash}', 1, 1
    FROM games WHERE slug = 'demo'`;
  execFileSync(
    'pnpm',
    [
      '--filter',
      '@bms/api',
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--command',
      sql,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const url = test.info().project.use.baseURL ?? '';
  await page.context().addCookies([{ name: 'bms_maker', value: key, url }]);
  await page.goto(`/edit/${slug}`);
  await expect(page.getByLabel('Boss name')).toHaveValue('The Deadline');
  return slug;
}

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
  await page.getByLabel('Email').fill(email);
  await button(page, 'Email me a link').click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.goto('/api/dev/inbox');
  const message = page.getByRole('article').filter({ hasText: email });
  await message.getByRole('link').first().click();
  await page.getByRole('link', { name: 'Sign in' }).click();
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
