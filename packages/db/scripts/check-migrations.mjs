// Fails when src/schema.ts was changed without running `pnpm --filter @bms/db generate`.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

// Generate into a copy, so that the check never changes the real migrations.
const temp = mkdtempSync(join(tmpdir(), 'bms-migrations-'));
try {
  cpSync('migrations', temp, { recursive: true });
  // drizzle-kit reads `out` as relative to the working directory, even when it is absolute.
  const out = `--out=${relative(process.cwd(), temp)}`;
  const { stdout, stderr } = spawnSync(
    'drizzle-kit',
    ['generate', '--dialect=sqlite', '--schema=./src/schema.ts', '--casing=snake_case', out],
    { encoding: 'utf8' },
  );
  // drizzle-kit exits with 0 even when it fails, so only this message means success.
  if (!stdout?.includes('No schema changes')) {
    console.error(stdout, stderr);
    console.error('The schema and the migrations differ. Run: pnpm --filter @bms/db generate');
    process.exitCode = 1;
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
