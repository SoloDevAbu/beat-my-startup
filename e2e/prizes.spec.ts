import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { signInByEmail } from './maker.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const KINDS = {
  boss: { start: 'Fight!', live: 'Your boss is live. Go and share it!' },
  merge: { start: 'Play!', live: 'Your game is live. Go and share it!' },
} as const;
type Kind = keyof typeof KINDS;

/** Plays with a simulated player, through the real page and the real game code. */
async function win(page: Page, slug: string, kind: Kind) {
  // The page loads the game from one of these files. Only the controls are different in ours.
  await page.route(/\/assets\/(src|merge)-[^/]+\.js$/, (route) =>
    route.fulfill({ path: 'packages/game/dist/autoplay.js', contentType: 'text/javascript' }),
  );
  await page.goto(`/g/${slug}`);
  await expect(page.getByText('Win to get: 30% off your first year')).toBeVisible();
  await button(page, KINDS[kind].start).click({ timeout: 20_000 });
  // The game runs in slow motion when the computer is busy.
  const won = page.getByRole('heading', { name: 'You won!' });
  const lost = page.getByRole('heading', { name: 'You lost' });
  await expect(won.or(lost)).toBeVisible({ timeout: 200_000 });
  // Even the simulated player loses about 1 fight in 100 and 1 puzzle in 5, and tries again like a
  // person.
  for (let tries = 0; tries < 4 && (await lost.isVisible()); tries++) {
    // The button ignores taps that were still meant for the game.
    await page.waitForTimeout(1_000);
    await button(page, 'One more try').click();
    await expect(lost).toBeHidden();
    await expect(won.or(lost)).toBeVisible({ timeout: 200_000 });
  }
  await expect(won).toBeVisible();
}

for (const kind of ['boss', 'merge'] as const)
  test(`a maker with Launch gives a prize for a ${kind} game, and a winner gets it`, async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(480_000);
    const name = `prize-${kind}-${info.project.name}-${Date.now()}`;
    const host = `${name}.example`;
    const code = `SECRET-${Date.now()}`;
    const made = await page.request.post('/api/games', { data: { url: host, kind } });
    const { slug } = await made.json();
    await page.goto(`/login?next=/edit/${slug}`);
    await signInByEmail(page, `${name}@example.com`);
    await button(page, 'Get Launch for $19').click();
    await button(page, 'Pay').click();
    await page.getByRole('link', { name: 'Back to your game' }).click();

    // The site must be proven before a prize can be saved.
    await page.getByLabel('What they win').fill('30% off your first year');
    await page.getByLabel('Code', { exact: true }).fill(code);
    await button(page, 'Save prize').click();
    await expect(page.getByRole('alert')).toContainText('prove that this is your site');
    const tag = await page.locator('code.copy').first().textContent();
    await page.request.post('/api/dev/sites', {
      data: { host, html: `<html><head>${tag}</head><body></body></html>` },
    });
    await button(page, 'Check my site').click();
    await expect(page.getByText('This site is yours.')).toBeVisible();
    await button(page, 'Save prize').click();
    await expect(page.getByText('Saved. Winners get this prize from now on.')).toBeVisible();
    await button(page, 'Publish').click();
    await expect(page.getByText(KINDS[kind].live)).toBeVisible();
    await checkPage(page, 'editor-with-prize');

    const { viewport, userAgent, isMobile, hasTouch, baseURL } = info.project.use;
    const context = await browser.newContext({
      ...(viewport !== undefined && { viewport }),
      ...(userAgent !== undefined && { userAgent }),
      ...(isMobile !== undefined && { isMobile }),
      ...(hasTouch !== undefined && { hasTouch }),
      ...(baseURL !== undefined && { baseURL }),
    });
    const player = await context.newPage();
    const email = `winner-${name}@example.com`;
    // Everything that reaches the player's browser before the prize is open.
    const seen: Promise<string>[] = [];
    player.on('response', (response) => seen.push(response.text().catch(() => '')));
    let checkWin = () => {};
    const mayCheck = new Promise<void>((resolve) => {
      checkWin = resolve;
    });
    await player.route('**/api/plays', async (route) => {
      await mayCheck;
      await route.continue();
    });
    await win(player, slug, kind);
    await expect(player.getByRole('heading', { name: 'Your prize: 30% off' })).toBeVisible();
    await expect(button(player, 'Checking your win…')).toBeDisabled();
    checkWin();
    await expect(button(player, 'Send my prize')).toBeEnabled();
    await expect(player.getByRole('link', { name: 'Make a game for your startup' })).toBeHidden();
    await checkPage(player, 'prize-form');
    await player.getByLabel('Where should we send it?').fill(email);
    await button(player, 'Send my prize').click();
    await expect(player.getByText(`We sent a link to ${email}.`)).toBeVisible();
    await player.goto('/api/dev/inbox');
    const message = player.getByRole('article').filter({ hasText: email }).first();
    await expect(message).not.toContainText(code);
    await message.getByRole('link').first().click();
    await checkPage(player, 'prize-closed');
    const everything = (await Promise.all(seen)).join();
    expect(everything.includes('30% off your first year')).toBe(true);
    expect(everything.includes(code), 'the code reached the browser too early').toBe(false);
    await button(player, 'Open my prize').click();
    await expect(player.getByText(code)).toBeVisible();
    await expect(player.getByRole('heading', { name: '30% off your first year' })).toBeFocused();
    await checkPage(player, 'prize-open');
    await player.getByRole('button', { name: /may send me news/ }).click();
    await expect(player.getByText('You get their news by email.')).toBeFocused();

    await page.reload();
    await expect(page.getByText('1 winner so far, and 1 said yes to your news.')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download their emails' }).click();
    const list = await readFile(await (await download).path(), 'utf8');
    expect(list).toContain(`"${email}",`);

    await player.getByRole('link', { name: 'Stop the news or delete my data' }).click();
    await checkPage(player, 'my-data');
    await button(player, 'Delete my data').click();
    await expect(player.getByRole('heading', { name: 'Deleted' })).toBeVisible();
    await page.reload();
    await expect(page.getByText('0 winners so far, and 0 said yes to your news.')).toBeVisible();
    await context.close();
  });
