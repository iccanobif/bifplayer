import { expect, test, type Page } from '@playwright/test';
import { fakePlayback, useTestLibrary } from './helpers';

// Player controls, with faked playback (see helpers.ts).

test.beforeEach(async ({ page }) => {
  await useTestLibrary(page);
  await fakePlayback(page);
});

async function expectButtonShows(page: Page, state: 'play' | 'pause'): Promise<void> {
  const btn = page.locator('#play-btn');
  if (state === 'pause') {
    await expect(page.locator('#icon-pause')).toBeVisible();
    await expect(page.locator('#icon-play')).toBeHidden();
    await expect(btn).toHaveAttribute('aria-label', 'Pause');
  } else {
    await expect(page.locator('#icon-play')).toBeVisible();
    await expect(page.locator('#icon-pause')).toBeHidden();
    await expect(btn).toHaveAttribute('aria-label', 'Play');
  }
}

test('play button turns into pause while playing, and back', async ({ page }) => {
  await page.goto('/#/Test%20Artist/2001%20-%20First%20Album');
  await page.locator('#list li[data-key]').first().click();
  await expectButtonShows(page, 'pause');

  await page.locator('#play-btn').click();
  await expectButtonShows(page, 'play');
  expect(await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);

  await page.locator('#play-btn').click();
  await expectButtonShows(page, 'pause');
  expect(await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.paused)).toBe(false);
});

test('pausing from outside the app (lock screen, headphones) updates the button', async ({ page }) => {
  await page.goto('/#/Test%20Artist/2001%20-%20First%20Album');
  await page.locator('#list li[data-key]').first().click();
  await expectButtonShows(page, 'pause');
  await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.pause());
  await expectButtonShows(page, 'play');
});

test('next / previous move through the folder and keep playing', async ({ page }) => {
  await page.goto('/#/Test%20Artist/2001%20-%20First%20Album');
  await page.locator('#list li[data-key]').first().click();
  await expect(page.locator('#np-title')).toHaveText('Intro');
  await page.locator('#next-btn').click();
  await expect(page.locator('#np-title')).toHaveText('No Regrets');
  await expect(page.locator('#list li.playing')).toContainText('No Regrets');
  await expectButtonShows(page, 'pause');
  await page.locator('#prev-btn').click();
  await expect(page.locator('#np-title')).toHaveText('Intro');
});
