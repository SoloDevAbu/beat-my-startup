import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { signInByEmail } from './maker.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Sends a believable win to the server. The fight itself has its own tests. */
async function win(page: Page, slug: string): Promise<string> {
  const { revision } = await (await page.request.get(`/api/games/${slug}`)).json();
  const session = await page.request.post(`/api/games/${slug}/sessions`, { data: { revision } });
  const { token } = await session.json();
  // The server compares the length of the fight with its own clock.
  await page.waitForTimeout(10_000);
  const stats = {
    outcome: 'win',
    durationMs: 11_000,
    bossDamagePermille: 1_000,
    stageReached: 3,
    hitsTaken: 1,
    dashes: 2,
  };
  const receipt = await (await page.request.post('/api/plays', { data: { token, stats } })).json();
  expect(receipt.accepted).toBe(true);
  return receipt.playId;
}

test('a maker with Launch gives a prize, and a winner gets it', async ({ page, browser }, info) => {
  test.setTimeout(60_000);
  const name = `prize-${info.project.name}-${Date.now()}`;
  const host = `${name}.example`;
  const made = await page.request.post('/api/games', { data: { url: host } });
  const { slug } = await made.json();
  await page.goto(`/login?next=/edit/${slug}`);
  await signInByEmail(page, `${name}@example.com`);
  await button(page, 'Get Launch for $19').click();
  await button(page, 'Pay').click();
  await page.getByRole('link', { name: 'Back to your boss' }).click();

  // The site must be proven before a prize can be saved.
  await page.getByLabel('What they win').fill('30% off your first year');
  await page.getByLabel('Code', { exact: true }).fill('BOSS30');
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
  await expect(page.getByText('Your boss is live. Go and share it!')).toBeVisible();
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
  const playId = await win(player, slug);
  const claim = await player.request.post('/api/prizes/claims', { data: { playId, email } });
  expect(await claim.json()).toEqual({ ok: true });
  await player.goto('/api/dev/inbox');
  const message = player.getByRole('article').filter({ hasText: email }).first();
  await expect(message).not.toContainText('BOSS30');
  await message.getByRole('link').first().click();
  await checkPage(player, 'prize-closed');
  await button(player, 'Open my prize').click();
  await expect(player.getByText('BOSS30')).toBeVisible();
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
