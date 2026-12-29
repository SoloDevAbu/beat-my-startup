import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';

const VARIABLE = 'E2E_DRAFT_KEYS';
const PER_PROJECT = 2;
const PROJECTS = ['mobile', 'desktop'];

const slugOf = (key: string) => `draft-${key.slice(0, 12)}`;

/**
 * Puts copies of the demo boss in the local database before the first test. During the tests, a
 * second program that writes to the same database file makes the app fail with "database is locked".
 */
export default function addDrafts() {
  const keys = Array.from({ length: PROJECTS.length * PER_PROJECT }, () =>
    randomBytes(32).toString('hex'),
  );
  const rows = keys.map((key) => {
    const hash = createHash('sha256').update(key).digest('hex');
    return `SELECT '${slugOf(key)}', '${slugOf(key)}', site_url, site_key, config, '${hash}', 1, 1
      FROM games WHERE slug = 'demo'`;
  });
  const sql = `INSERT INTO games
    (id, slug, site_url, site_key, config, maker_key_hash, created_at, updated_at)
    ${rows.join(' UNION ALL ')}`;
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
  // The test workers start later and get this variable.
  process.env[VARIABLE] = keys.join(',');
}

/** Opens a draft that this browser made. Each test needs its own `index`. */
export async function openDraft(page: Page, index: 0 | 1) {
  const { name, use } = test.info().project;
  const keys = (process.env[VARIABLE] ?? '').split(',');
  const key = keys[PROJECTS.indexOf(name) * PER_PROJECT + index] ?? '';
  await page.context().addCookies([{ name: 'bms_maker', value: key, url: use.baseURL ?? '' }]);
  await page.goto(`/edit/${slugOf(key)}`);
  await expect(page.getByLabel('Boss name')).toHaveValue('The Deadline');
  return slugOf(key);
}
