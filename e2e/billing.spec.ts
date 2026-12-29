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
