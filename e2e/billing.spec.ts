import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { openDraft, signInByEmail } from './maker.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a maker buys Launch for one boss', async ({ page }) => {
  const slug = await openDraft(page);
  await page.goto(`/login?next=/edit/${slug}`);
  await signInByEmail(page, `${slug}@example.com`);
  await expect(page.getByRole('heading', { name: 'Give this boss a launch' })).toBeVisible();
  await checkPage(page, 'editor-with-launch-offer');

  // Going back from the payment page buys nothing.
  await button(page, 'Get Launch for $19').click();
  await button(page, 'Go back').click();
  await button(page, 'Get Launch for $19').click();
  await button(page, 'Pay').click();
  await expect(page.getByRole('heading', { name: 'Launch is on' })).toBeVisible();
  await checkPage(page, 'launch-is-on');
  await page.getByRole('link', { name: 'Back to your boss' }).click();
  await expect(page.getByText('Launch is on for this boss.')).toBeVisible();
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

  const site = 'http://shop.example/';
  await page.route(site, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Shop</title><h1>My shop</h1>${code}
        <iframe id="direct" title="Direct" src="${baseURL}/g/${slug}"></iframe></html>`,
    }),
  );
  await page.goto(site);
  const boss = page.frameLocator('iframe[title="Boss fight"]');
  await expect(boss.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('embedded.png'), fullPage: true });

  // The frame can neither read the shop nor send its visitors somewhere else.
  const frame = page.frame({ url: `${baseURL}/embed/${slug}` });
  const tryTo = (code: string) =>
    frame?.evaluate((text) => {
      try {
        // biome-ignore lint/security/noGlobalEval: a short attack that belongs in this test.
        (0, eval)(text);
        return 'worked';
      } catch (error) {
        return (error as Error).name;
      }
    }, code);
  expect(await tryTo('parent.document.title')).toBe('SecurityError');
  expect(await tryTo('top.location.href = "about:blank"')).toBe('SecurityError');
  await expect(page.getByRole('heading', { name: 'My shop' })).toBeVisible();
  // The normal page refuses to be framed.
  const direct = page.frameLocator('#direct');
  await expect(direct.getByRole('heading', { name: 'The Deadline' })).toHaveCount(0);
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
