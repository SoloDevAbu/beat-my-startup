/**
 * Contact sheets of a fight, for review: a bot plays while the page draws every frame we ask for.
 * node scripts/sheet.mjs <out.png> "<query>" [everySteps=30] [frames=24] [firstStep=0]
 * Needs `pnpm playground` running and Playwright available.
 */
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const [out = 'sheet.png', query = 'bot=average', every = 30, frames = 24, first = 0] =
  process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 270, height: 480 } });
page.on('pageerror', (error) => console.error('page error:', error.message));
await page.goto(`http://localhost:5180/?manual&${query}`);
await page.waitForFunction(() => window.fight);
const shots = [];
await page.evaluate((n) => window.fight.advance(n), Number(first));
for (let i = 0; i < Number(frames); i++) {
  await page.evaluate(async (n) => {
    window.fight.advance(n);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, Number(every));
  shots.push((await page.screenshot()).toString('base64'));
}
const images = shots
  .map((s, i) => {
    const at = ((Number(first) + (i + 1) * Number(every)) / 60).toFixed(1);
    return `<figure><img src="data:image/png;base64,${s}"><figcaption>${at}s</figcaption></figure>`;
  })
  .join('');
await page.setViewportSize({ width: 270 * 8 + 80, height: 600 });
await page.setContent(
  `<style>body{margin:0;background:#333;color:#fff;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:8px}figure{margin:0}figcaption{text-align:center}</style>${images}`,
);
await page.screenshot({ path: out, fullPage: true });
console.log(JSON.stringify(await page.evaluate(() => window.fightEvents ?? null)));
await browser.close();
