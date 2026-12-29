// Adds the demo game to the local database. Safe to run many times.
import { execFileSync } from 'node:child_process';
import { sampleBoss } from '@bms/shared/testing';

const config = JSON.stringify(sampleBoss).replaceAll("'", "''");
const now = Date.now();
const sql = `INSERT INTO games
  (id, slug, site_url, site_key, config, status, official, created_at, updated_at)
  VALUES ('00000000-0000-4000-8000-000000000001', 'demo', 'https://example.com/', 'example.com',
    '${config}', 'published', 1, ${now}, ${now})
  ON CONFLICT (id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at`;

execFileSync('wrangler', ['d1', 'execute', 'DB', '--local', '--command', sql], {
  stdio: ['ignore', 'ignore', 'inherit'],
});
