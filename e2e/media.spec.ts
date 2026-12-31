import { expect, test } from '@playwright/test';
import { useTestLibrary } from './helpers';

// Real media (no faking): the browser must actually load the file's audio.
// Uses the test library (e2e/fixtures/music).

test.beforeEach(async ({ page }) => {
  await useTestLibrary(page);
});

test('webm with a video track is listed and its audio loads', async ({ page }) => {
  await page.goto('/#/Videos');
  const item = page.locator('#list li[data-key$=".webm"]');
  await expect(item).toBeVisible();
  await expect(item.locator('.ext')).toHaveText('webm');
  await item.click();

  const audio = page.locator('#audio');
  await expect.poll(
    () => audio.evaluate((a: HTMLAudioElement) => ({ ready: a.readyState >= 1, error: a.error?.code ?? 0 })),
    { timeout: 15000 },
  ).toEqual({ ready: true, error: 0 });
  const duration = await audio.evaluate((a: HTMLAudioElement) => a.duration);
  expect(duration).toBeGreaterThan(1);  // files are 3 s long
  await expect(page.locator('#np-title')).toHaveText('Clip With Video [webm]');
});

test('mp4 with a video track is listed and its audio loads', async ({ page }) => {
  await page.goto('/#/Videos');
  // AAC is patent-encumbered: some open-source test browser builds lack it,
  // while the real phone browsers (Chrome, Safari, Firefox) all have it.
  const aac = await page.evaluate(() => document.createElement('audio').canPlayType('audio/mp4; codecs="mp4a.40.2"'));
  test.skip(aac === '', 'this test browser build has no AAC decoder');

  const item = page.locator('#list li[data-key$=".mp4"]');
  await expect(item).toBeVisible();
  await expect(item.locator('.ext')).toHaveText('mp4');
  await item.click();

  const audio = page.locator('#audio');
  await expect.poll(
    () => audio.evaluate((a: HTMLAudioElement) => ({ ready: a.readyState >= 1, error: a.error?.code ?? 0 })),
    { timeout: 15000 },
  ).toEqual({ ready: true, error: 0 });
  expect(await audio.evaluate((a: HTMLAudioElement) => a.duration)).toBeGreaterThan(1);
});
