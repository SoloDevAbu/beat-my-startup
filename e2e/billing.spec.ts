import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { openDraft, signInByEmail } from './maker.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a maker buys Launch for one boss', async ({ page }) => {
  const slug = await openDraft(page);
  await page.goto(`/login?next=/edit/${slug}`);
  await signInByEmail(page, `${slug}@example.com`);
  await expect(page.getByRole('heading', { name: 'Give this boss a launch' })).toBeVisible();
  await button(page, 'Publish').click();
  await expect(page.getByText('Your boss is live. Go and share it!')).toBeVisible();
  await checkPage(page, 'editor-with-launch-offer');
  const ourLink = page.getByRole('link', { name: 'Made with Beat My Startup' });
  await page.goto(`/g/${slug}`);
  await expect(ourLink).toBeVisible();
  await checkPage(page, 'free-boss');
  await page.goto(`/edit/${slug}`);

  // Going back from the payment page buys nothing.
  await button(page, 'Get Launch for $19').click();
  await button(page, 'Go back').click();
  await button(page, 'Get Launch for $19').click();
  await button(page, 'Pay').click();
  await expect(page.getByRole('heading', { name: 'Launch is on' })).toBeVisible();
  await checkPage(page, 'launch-is-on');
  await page.getByRole('link', { name: 'Back to your boss' }).click();
  await expect(page.getByText('Launch is on for this boss.')).toBeVisible();
  await page.goto(`/g/${slug}`);
  // Only the app draws this button. The server already sends the name of the boss.
  await expect(button(page, 'Fight!')).toBeVisible({ timeout: 20_000 });
  await expect(ourLink).toBeHidden();

  // An admin sets the sponsored week by hand. Until there is a page for that, the database does.
  const until = Date.now() + 60_000;
  const sql = `UPDATE games SET sponsored_until = ${until} WHERE slug = '${slug}'`;
  const command = '--filter @bms/api exec wrangler d1 execute DB --local --command'.split(' ');
  execFileSync('pnpm', [...command, sql], { stdio: ['ignore', 'ignore', 'inherit'] });
  await page.reload();
  await expect(page.getByText('Sponsored', { exact: true })).toBeVisible();
});

test('a maker with Pro puts a boss on another site', async ({ page, baseURL }) => {
  const slug = await openDraft(page);
  await page.goto('/login?next=/pricing');
  await signInByEmail(page, `${slug}@example.com`);
  await button(page, 'Get Pro').click();
  await button(page, 'Pay').click();
  await expect(page.getByRole('heading', { name: 'Pro is on' })).toBeVisible();
  await page.goto(`/edit/${slug}`);
  await button(page, 'Publish').click();
  const code = (await page.locator('.snippet').textContent()) ?? '';
  expect(code).toContain(`${baseURL}/embed/${slug}`);
  await checkPage(page, 'editor-with-embed-code');

  await expect(page.getByText('Nobody has fought this boss yet.')).toBeVisible();
  await page.request.post(`/api/games/${slug}/shares`);
  await page.reload();
  await expect(page.getByRole('table').getByRole('row')).toHaveText([
    'DayPlaysWinsShares',
    /^\d{4}-\d\d-\d\d001$/,
    'Since the start001',
  ]);
  await checkPage(page, 'editor-with-numbers');

  // A real server at another address, because browsers do not let a made-up site open localhost.
  const shop = createServer((_request, response) => {
    response.setHeader('content-type', 'text/html');
    response.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Shop</title><h1>My shop</h1>${code}
      <iframe title="Direct" src="${baseURL}/g/${slug}"></iframe></html>`);
  });
  await new Promise<void>((resolve) => shop.listen(0, '127.0.0.1', resolve));
  const session = page.waitForResponse(`**/api/games/${slug}/sessions`);
  await page.goto(`http://127.0.0.1:${(shop.address() as AddressInfo).port}/`);
  const boss = page.frameLocator('iframe[title="Boss fight"]');
  await expect(boss.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('embedded.png'), fullPage: true });
  await boss.getByRole('button', { name: 'Fight!' }).click();
  expect((await session).status()).toBe(200);
  await expect(boss.getByRole('heading', { name: 'The Deadline' })).toBeHidden();

  // The frame can neither read the shop nor send its visitors somewhere else.
  const frame = page.frame({ url: `${baseURL}/embed/${slug}` });
  const attack = await frame?.evaluate(() => {
    const names: string[] = [];
    for (const act of [
      () => window.parent.document.title,
      () => window.top?.location.assign('about:blank'),
    ]) {
      try {
        act();
        names.push('worked');
      } catch (error) {
        names.push((error as Error).name);
      }
    }
    return names;
  });
  expect(attack).toEqual(['SecurityError', 'SecurityError']);
  await expect(page.getByRole('heading', { name: 'My shop' })).toBeVisible();
  // The normal page refuses to be framed.
  const direct = page.frameLocator('iframe[title="Direct"]');
  await expect(direct.getByRole('heading', { name: 'The Deadline' })).toHaveCount(0);
  shop.close();
});

test('no other page can be framed, whatever the spelling of its address', async ({ page }) => {
  for (const path of ['/', '/pricing', '/edit/demo', '/g/demo', '/G/demo', '/EMBED/demo']) {
    // A real visit, because the server answers other requests for a page differently.
    const response = await page.goto(path);
    expect(response?.headers()['x-frame-options'], path).toBe('SAMEORIGIN');
  }
});

test('a maker subscribes to Pro, cancels it and gets a refund', async ({ page }, info) => {
  await page.goto('/pricing');
  await checkPage(page, 'pricing');
  await button(page, 'Get Pro').click();
  await signInByEmail(page, `pro-${info.project.name}-${Date.now()}@example.com`);
  await button(page, 'Get Pro').click();
  await button(page, 'Pay').click();
  await expect(page.getByRole('heading', { name: 'Pro is on' })).toBeVisible();
  await page.getByRole('link', { name: 'See your bosses' }).click();
  await expect(page.getByText('It renews on')).toBeVisible();
  await checkPage(page, 'dashboard-with-pro');

  await button(page, 'Change card or cancel Pro').click();
  await button(page, 'Cancel subscription').click();
  await expect(page.getByText('Pro ends on')).toBeVisible();
  await button(page, 'Change card or cancel Pro').click();
  await button(page, 'Refund').click();
  await expect(page.getByText('You are on the Free plan.')).toBeVisible();
});
