import { execFileSync } from 'node:child_process';

const pnpm = (...args: string[]) =>
  execFileSync('pnpm', args, { stdio: ['ignore', 'ignore', 'inherit'] });

export default function setup() {
  // Some limits count per day, so without this a few local runs in one day would use them up.
  const wrangler = 'exec wrangler d1 execute DB --local --command'.split(' ');
  pnpm('--filter', '@bms/api', ...wrangler, 'DELETE FROM rate_limits');
  // The game with a simulated player, for the tests that need to win.
  pnpm('--filter', '@bms/game', 'build:autoplay');
}
