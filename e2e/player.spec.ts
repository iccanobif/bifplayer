import { expect, test, type Page } from '@playwright/test';

// Player controls. Real audio support differs between the test browsers
// (codecs, no audio device in the container), so playback is faked at the
// HTMLMediaElement level: play()/pause()/paused behave like a real player and
// fire the same events, which is all the UI listens to.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('bifplayer.settings', JSON.stringify({
      base: 'http://localhost:8080/music/',
      key: 'devkey',
    }));
    const playing = new WeakSet<HTMLMediaElement>();
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
      configurable: true,
      get(this: HTMLMediaElement) { return !playing.has(this); },
    });
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!playing.has(this)) {
        playing.add(this);
        this.dispatchEvent(new Event('play'));
      }
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
      if (playing.delete(this)) this.dispatchEvent(new Event('pause'));
    };
  });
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
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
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
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  await expectButtonShows(page, 'pause');
  await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.pause());
  await expectButtonShows(page, 'play');
});

test('next / previous move through the folder and keep playing', async ({ page }) => {
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  await expect(page.locator('#np-title')).toHaveText('Intro');
  await page.locator('#next-btn').click();
  await expect(page.locator('#np-title')).toHaveText('No Regrets');
  await expect(page.locator('#list li.playing')).toContainText('No Regrets');
  await expectButtonShows(page, 'pause');
  await page.locator('#prev-btn').click();
  await expect(page.locator('#np-title')).toHaveText('Intro');
});
