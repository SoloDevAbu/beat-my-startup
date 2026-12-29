// Fails when the built app is larger than its limits. Run `pnpm build` first.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const compressedKb = (folder: string, pattern: RegExp) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => pattern.test(file))
    .reduce((sum, file) => sum + gzipSync(readFileSync(join(folder, file))).length / 1_000, 0);

const checks = [
  // The brief allows 1.5 MB for the game. Counting the whole site keeps the check simple and strict.
  {
    name: 'Everything a player can download',
    kb: compressedKb('apps/web/dist', /\.\w+$/),
    max: 1_500,
  },
  // Cloudflare's free plan allows 3 MB.
  { name: 'API Worker', kb: compressedKb('apps/api/dist', /\.js$/), max: 1_000 },
];

for (const { name, kb, max } of checks) {
  // Zero means that the build is missing, not that it is small.
  const ok = kb > 0 && kb <= max;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${kb.toFixed(0)} kB of ${max} kB compressed`);
  if (!ok) process.exitCode = 1;
}
