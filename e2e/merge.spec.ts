import { expect, type Page, test } from '@playwright/test';
import { checkPage } from './check-page.ts';
import { signInByEmail } from './maker.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Drops everything in the middle without looking, until the box is too full. */
async function fillTheBox(page: Page) {
  await expect(page.locator('.stage-screen')).toBeHidden();
  const lost = page.getByRole('heading', { name: 'You lost' });
  // One drop for each press. Too early ones are ignored.
  await expect(async () => {
    await page.keyboard.press('Space');
    expect(await lost.isVisible()).toBe(true);
  }).toPass({ intervals: [250], timeout: 100_000 });
}

test('a maker makes a merge game from a link, publishes it, and a player plays it', async ({
  page,
}, info) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (line) => line.type() === 'error' && errors.push(line.text()));

  // How a site that lists products sends its makers here.
  await page.goto('/?game=merge&url=tuneloop.example&category=Music');
  await expect(page.getByLabel('Your website')).toHaveValue('tuneloop.example');
  await expect(page.getByRole('radio', { name: 'Merge puzzle' })).toBeChecked();
  await button(page, 'Make my game').click();
  await expect(page).toHaveURL(/\/edit\/tuneloop-[a-z0-9]{8}$/);
  const slug = page.url().split('/').at(-1) ?? '';

  await expect(page.getByLabel('Pictures')).toHaveValue('music');
  await page.getByLabel('Name of thing 1').fill('First hum');
  await page.getByLabel('Pictures').selectOption('video');
  await expect(page.getByLabel('Name of thing 2')).not.toHaveValue('');
  await expect(page.getByLabel('When the box is too full')).toHaveValue('Rendering failed at 99%.');
  // What the maker wrote stays.
  await expect(page.getByLabel('Name of thing 1')).toHaveValue('First hum');
  await page.getByLabel('Pictures').selectOption('music');
  await expect(page.getByLabel('Name of thing 2')).toHaveValue('Headphones');
  await button(page, 'Use the standard words of these pictures').click();
  await expect(page.getByLabel('Name of thing 1')).toHaveValue('Music note');
  await page.getByLabel('Name of thing 1').fill('First hum');
  await page.getByLabel('Name of thing 7').fill('  ');
  await button(page, 'Save').click();
  await expect(page.getByRole('alert')).toHaveText('Name of thing 7: Write something here');
  await page.getByLabel('Name of thing 7').fill('Stadium tour');
  await checkPage(page, 'merge-editor');

  await button(page, 'Try the game').click();
  await expect(button(page, 'Play!')).toBeEnabled({ timeout: 20_000 });
  await button(page, 'Play!').click();
  await expect(page.locator('.stage-screen')).toBeHidden();
  await button(page, 'Back to the setup').click();

  await button(page, 'Sign in to publish').click();
  await signInByEmail(page, `${slug}@example.com`);
  await button(page, 'Publish').click();
  await expect(page.getByRole('status')).toHaveText('Your game is live. Go and share it!');

  // Later, other pictures still leave the maker's words alone.
  await page.reload();
  await page.getByLabel('Pictures').selectOption('podcast');
  await expect(page.getByLabel('Name of thing 2')).toHaveValue('Microphone');
  await expect(page.getByLabel('Name of thing 1')).toHaveValue('First hum');

  await page.goto(`/g/${slug}`);
  await expect(page.getByRole('heading', { name: 'Tuneloop Merge' })).toBeVisible();
  await expect(button(page, 'Play!')).toBeEnabled({ timeout: 20_000 });
  await checkPage(page, 'merge-start');
  await button(page, 'Play!').click();
  await page.waitForTimeout(3_000);
  await page.screenshot({ path: info.outputPath('merge-playing.png') });
  await fillTheBox(page);
  // Points appear only when the server played the same moves and got the same result.
  await expect(page.getByText(/^[\d,]+ points$/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/The goal is Stadium tour\.$/)).toBeVisible();
  await page.waitForTimeout(1_500);
  await checkPage(page, 'merge-lost');

  if (await page.evaluate(() => MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus'))) {
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
    const download = page.waitForEvent('download');
    await button(page, 'Share the clip').click();
    const clip = await download;
    expect(clip.suggestedFilename()).toMatch(/^merge-game\.(mp4|webm)$/);
    await clip.saveAs(info.outputPath(clip.suggestedFilename()));
  }

  // The next game starts at once.
  await button(page, 'One more try').click();
  await expect(page.locator('.stage-screen')).toBeHidden();
  expect(errors).toEqual([]);
});
