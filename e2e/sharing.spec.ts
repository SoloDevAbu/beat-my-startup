import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';

test('a shared link shows its preview without scripts', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/g/demo');
  await expect(page.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await expect(page).toHaveTitle('Can you beat The Deadline? | Beat My Startup');

  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(image).toContain(`${baseURL}/api/games/demo/card.png`);
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<body style="margin:0"><img alt="Preview" src="${image}"></body>`);
  const size = () =>
    page.getByAltText('Preview').evaluate((img: HTMLImageElement) => img.naturalWidth);
  await expect.poll(size).toBe(1200);
  await page.screenshot({ path: test.info().outputPath('preview.png') });
  await context.close();
});

test('the web app takes over a shared page without loading the game again', async ({ page }) => {
  // The start screen must never give way to a loading text.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes('Opening the game')) {
        document.documentElement.dataset.flashed = 'yes';
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const calls: string[] = [];
  page.on('request', (request) => calls.push(new URL(request.url()).pathname));
  await page.goto('/g/demo');
  // Only the web app has this button.
  await expect(page.getByRole('button', { name: 'Fight!' })).toBeEnabled({ timeout: 20_000 });
  expect(calls).not.toContain('/api/games/demo');
  expect(await page.locator('html').getAttribute('data-flashed')).toBeNull();
  // The page names the engine, so that it loads next to the app. A wrong name would load it twice.
  const engine = await page
    .locator('link[rel="modulepreload"][href*="/assets/"]')
    .evaluateAll((links: HTMLLinkElement[]) => links.map((link) => new URL(link.href).pathname));
  expect(engine.length).toBeGreaterThan(0);
  for (const file of engine) expect(calls.filter((call) => call === file)).toHaveLength(1);
  await checkPage(page, 'shared-game');
});

/** Runs in the page. */
const recordsClips = () =>
  'MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype;

/** Plays until the boss wins, because nobody dodges here. */
async function loseFight(page: Page) {
  await page.goto('/g/demo');
  await page.getByRole('button', { name: 'Fight!' }).click({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'You lost' })).toBeVisible({ timeout: 60_000 });
}

test('a player shares the link and a clip of the fight', async ({ page, baseURL }, info) => {
  test.setTimeout(120_000);
  // Share menus belong to the device, so test what happens without one.
  await page.addInitScript(() => {
    for (const name of ['share', 'canShare']) {
      Object.defineProperty(Navigator.prototype, name, { value: undefined });
    }
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => Object.assign(window, { copied: text }) },
    });
  });
  await loseFight(page);
  await expect(page.getByText(/^[\d,]+ points$/)).toBeVisible();
  await page.getByRole('button', { name: 'Dare a friend' }).click();
  await expect(page.getByRole('status').first()).toHaveText('Link copied. Go and paste it!');
  const copied = await page.evaluate(() => (window as { copied?: string }).copied);
  expect(copied).toMatch(/^I scored [\d,]+ against The Deadline\. Can you beat that\? /);
  expect(copied).toContain(`${baseURL}/g/demo?play=`);

  const canRecord = await page.evaluate(recordsClips);
  console.log(`Clips in ${info.project.name}: ${canRecord}`);
  const shareClip = page.getByRole('button', { name: 'Share the clip' });
  if (!canRecord) {
    // Longer than a clip needs to finish.
    await page.waitForTimeout(5_000);
    await expect(shareClip).toBeHidden();
    return;
  }
  await expect(shareClip).toBeVisible();
  await checkPage(page, 'lost-with-clip');
  const download = page.waitForEvent('download');
  await shareClip.click();
  const clip = await download;
  expect(clip.suggestedFilename()).toMatch(/^boss-fight\.(mp4|webm)$/);
  await clip.saveAs(info.outputPath(clip.suggestedFilename()));
  await expect(page.getByRole('status').first()).toHaveText('Look in your downloads for the file!');

  const bytes = await readFile(await clip.path());
  const type = clip.suggestedFilename().endsWith('mp4') ? 'video/mp4' : 'video/webm';
  // Plays to the end, because a broken video can still start well.
  // In an empty tab, because our own pages may not load a video from such an address.
  const player = await page.context().newPage();
  const video = await player.evaluate(
    async (source) => {
      const element = document.createElement('video');
      element.muted = true;
      element.playbackRate = 4;
      element.src = source;
      await new Promise((resolve, reject) => {
        element.onended = resolve;
        element.onerror = () =>
          reject(new Error(`The clip does not play: ${element.error?.message}`));
        element.play().catch(reject);
      });
      return { width: element.videoWidth, seconds: element.currentTime };
    },
    `data:${type};base64,${bytes.toString('base64')}`,
  );
  expect(video.width).toBeGreaterThan(300);
  expect(video.seconds).toBeGreaterThan(4);
});

test('a player gets on the board, and the shared link shows the score', async ({ page }, info) => {
  test.setTimeout(120_000);
  await loseFight(page);
  const points = await page.getByText(/^[\d,]+ points$/).textContent();
  const score = points?.split(' ')[0] ?? '';
  const name = `${info.project.name} ${Date.now() % 100_000}`;
  await page.getByLabel('Your name for the leaderboard').fill(name);
  await page.getByRole('button', { name: 'Add me' }).click();
  await expect(page.getByText(`You are on the board as ${name}.`)).toBeVisible();
  await checkPage(page, 'on-the-board');

  const card = page.waitForEvent('download');
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await page.getByRole('button', { name: 'Share the card' }).click();
  await (await card).saveAs(info.outputPath('score-card.png'));

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => Object.assign(window, { url: data.url }),
    });
  });
  await page.getByRole('button', { name: 'Dare a friend' }).click();
  const url = await page.evaluate(() => (window as { url?: string }).url);
  const preview = await (await page.request.get(url ?? '')).text();
  expect(preview).toContain(`<title>${name} scored ${score} against The Deadline`);

  await page.goto(url ?? '');
  await expect(page.getByRole('button', { name: 'Fight!' })).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText(`${name} scored ${score} points. Can you beat that?`)).toBeVisible();
  await checkPage(page, 'dare');
  await page.getByRole('button', { name: 'Fight!' }).click();
  await expect(
    page.getByText(new RegExp(`^(You beat|Exactly as many as|[\\d,]+ points behind) ${name}`)),
  ).toBeVisible({ timeout: 60_000 });
});

test('a fight still works when it cannot be saved', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('**/api/games/demo/sessions', (route) => route.abort());
  await loseFight(page);
  await expect(page.getByText('We could not save this game')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dare a friend' })).toBeVisible();
  await expect(page.getByLabel('Your name for the leaderboard')).toBeHidden();
});

test('the share menu gets the clip, and closing it saves nothing', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    const share = async (data: ShareData) => {
      shared.push(`${data.files?.[0]?.name ?? 'link'} ${data.text}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
      throw new DOMException('Closed', 'AbortError');
    };
    Object.defineProperty(Navigator.prototype, 'share', { value: share });
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true });
  });
  let downloads = 0;
  page.on('download', () => downloads++);
  await loseFight(page);
  const canRecord = await page.evaluate(recordsClips);
  if (canRecord) await page.getByRole('button', { name: 'Share the clip' }).dblclick();
  else await page.getByRole('button', { name: 'Dare a friend' }).dblclick();
  await page.waitForTimeout(1_000);
  const shared = await page.evaluate(() => (window as { shared?: string[] }).shared);
  expect(shared).toHaveLength(1);
  expect(shared?.[0]).toMatch(canRecord ? /^boss-fight\.\w+ .*\/g\/demo\?play=/ : /^link /);
  expect(downloads).toBe(0);
});

test('turning the phone drops the clip, and the next fight has one again', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/g/demo');
  await page.getByRole('button', { name: 'Fight!' }).click({ timeout: 20_000 });
  await page.waitForTimeout(1_000);
  await page.setViewportSize({ width: 800, height: 500 });
  const lost = page.getByRole('heading', { name: 'You lost' });
  await expect(lost).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(500);
  const shareClip = page.getByRole('button', { name: 'Share the clip' });
  await expect(shareClip).toBeHidden();
  // Starts again while the first clip would still be running.
  await page.getByRole('button', { name: 'One more try' }).click();
  await expect(lost).toBeHidden();
  await expect(lost).toBeVisible({ timeout: 60_000 });
  if (await page.evaluate(recordsClips)) await expect(shareClip).toBeVisible();
});

test('a browser that cannot record still plays the whole fight', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => Reflect.deleteProperty(window, 'MediaRecorder'));
  await loseFight(page);
  await expect(page.getByRole('button', { name: 'Dare a friend' })).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(page.getByRole('button', { name: 'Share the clip' })).toBeHidden();
});
