// Fails when src/schema.ts was changed without running `pnpm --filter @bms/db generate`.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'bms-migrations-'));
try {
  cpSync('migrations', temp, { recursive: true });
  const before = readdirSync(temp).length;
  // drizzle-kit reads `out` as relative to the working directory, even when it is absolute.
  const out = relative(process.cwd(), temp);
  execFileSync(
    'drizzle-kit',
    [
      'generate',
      '--dialect=sqlite',
      '--schema=./src/schema.ts',
      '--casing=snake_case',
      `--out=${out}`,
    ],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  );
  if (readdirSync(temp).length !== before) {
    console.error('The schema and the migrations differ. Run: pnpm --filter @bms/db generate');
    process.exitCode = 1;
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
