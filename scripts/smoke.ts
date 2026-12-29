// Checks that a site answers: node scripts/smoke.ts staging|production|http://localhost:8787
import { setTimeout as wait } from 'node:timers/promises';
import { readDeploySettings } from './deploy-settings.ts';

const where = process.argv[2] ?? '';
const site = where.startsWith('http') ? where : readDeploySettings(where).vars.APP_ORIGIN;
const { origin } = new URL(site);
const isLocal = new URL(origin).hostname === 'localhost';

const checks: [path: string, isRight: (response: Response) => boolean | Promise<boolean>][] = [
  // Reads the database.
  ['/api/health', async (r) => r.ok && (await r.text()).includes('true')],
  ['/', async (r) => r.ok && (await r.text()).includes('Beat My Startup')],
  // The server filled in the game, so the web app, the database and the demo games are all there.
  ['/g/demo', async (r) => r.ok && (await r.text()).includes('id="game-data"')],
  ['/api/games/demo/card.png', (r) => r.ok && r.headers.get('content-type') === 'image/png'],
  // Fails when a key for sign-in is missing.
  ['/api/me', async (r) => r.ok && (await r.text()).includes('"user":null')],
  // The fake inbox shows login links, so it must never answer on a real address.
  ['/api/dev/inbox', (r) => isLocal || r.status === 404],
];

async function tryOnce(): Promise<string[]> {
  const results = await Promise.all(
    checks.map(async ([path, isRight]) => {
      try {
        const signal = AbortSignal.timeout(10_000);
        const response = await fetch(origin + path, { redirect: 'manual', signal });
        return (await isRight(response)) ? [] : [`${path} answered ${response.status}`];
      } catch (error) {
        return [`${path} failed: ${error instanceof Error ? error.message : error}`];
      }
    }),
  );
  return results.flat();
}

// A new version, and even more a new domain, takes a moment to reach every place.
const TRIES = Number(process.argv[3] ?? 6);
for (let i = 1; ; i += 1) {
  const problems = await tryOnce();
  if (problems.length === 0) break;
  console.error(`Try ${i} of ${TRIES}:\n  ${problems.join('\n  ')}`);
  if (i === TRIES) process.exit(1);
  await wait(10_000);
}
console.log(`ok   ${origin} works`);
