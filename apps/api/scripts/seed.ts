// Adds the demo games to a database. Safe to run many times. The arguments go to Wrangler:
//   pnpm --filter @bms/api db:seed --local
//   pnpm --filter @bms/api db:seed --remote --env staging
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { allDemoGames, demoGamesSql } from '../src/demo-games.ts';

// A file, because the text is too long for a command line on some systems.
const folder = mkdtempSync(join(tmpdir(), 'bms-seed-'));
try {
  const file = join(folder, 'demo.sql');
  writeFileSync(file, demoGamesSql(Date.now(), await allDemoGames()));
  execFileSync('wrangler', ['d1', 'execute', 'DB', ...process.argv.slice(2), '--file', file], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
} finally {
  rmSync(folder, { recursive: true });
}
