import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** Saves a screenshot and fails on serious accessibility problems. */
async function checkPage(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
  const { violations } = await new AxeBuilder({ page }).exclude('canvas').analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

// The full fight is added here together with the game in Phase 2.
test('a visitor can open the demo boss from the home page', async ({ page }) => {
  await page.goto('/');
  await checkPage(page, 'home');
  await page.getByRole('link', { name: 'Meet the demo boss' }).click();
  await expect(page.getByRole('heading', { name: 'The Deadline' })).toBeVisible();
  await checkPage(page, 'demo');
});

test('a wrong link shows a friendly message', async ({ page }) => {
  await page.goto('/g/no-such-boss');
  await expect(page.getByRole('alert')).toHaveText('This game does not exist.');
  await checkPage(page, 'missing-game');
});
