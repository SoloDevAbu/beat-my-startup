import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';

/** Puts a copy of the demo boss in the local database, as a draft that this browser made. */
export async function openDraft(page: Page) {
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

/** Starts on the login page and ends on the page that was asked for before it. */
export async function signInByEmail(page: Page, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.goto('/api/dev/inbox');
  const message = page.getByRole('article').filter({ hasText: email });
  await message.getByRole('link').first().click();
  await page.getByRole('link', { name: 'Sign in' }).click();
}
