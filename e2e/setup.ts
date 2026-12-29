import { execFileSync } from 'node:child_process';

/** Some limits count per day, so without this a few local runs in one day would use them up. */
export default function clearLimits() {
  const sql = 'DELETE FROM rate_limits';
  const command = `--filter @bms/api exec wrangler d1 execute DB --local --command`;
  execFileSync('pnpm', [...command.split(' '), sql], { stdio: ['ignore', 'ignore', 'inherit'] });
}
