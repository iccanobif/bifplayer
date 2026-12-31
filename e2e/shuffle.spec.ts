import { expect, test, type Page } from '@playwright/test';
import { countTracks, fakePlayback, useTestLibrary } from './helpers';

test.beforeEach(async ({ page }) => {
  await useTestLibrary(page);
  await fakePlayback(page);
});

// Track order of e2e/fixtures/music/Test Artist/2001 - First Album
const FIRST_ALBUM = ['Intro', 'No Regrets', 'My Own Ending', 'ゆびきりげんまん', 'Too Far To See [You]',
  'Song for Friends', 'Ignored Voices', 'Intermission', 'Life Goes On', 'Another Song', 'Twelve Bars', 'Outro'];

async function shuffledCount(page: Page): Promise<number> {
  const toast = page.locator('#toast');
  await expect(toast).toHaveText(/^Shuffling \d+ tracks?$/, { timeout: 20000 });
  const n = Number((await toast.textContent())!.match(/\d+/)![0]);
  await toast.evaluate((t) => { t.textContent = ''; }); // so the next shuffle's toast is detected
  return n;
}

async function expectShuffle(page: Page, through: string | null): Promise<void> {
  const btn = page.locator('#shuffle');
  const info = page.locator('#shuffle-info');
  await expect(btn).toHaveText('🔀 Shuffle'); // the label never changes; state is shown by aria-pressed
  if (through === null) {
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await expect(info).toBeHidden();
  } else {
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await expect(info).toBeVisible();
    await expect(info).toHaveText(`🔀 Shuffling through ${through}`);
  }
}

/** Titles of the next `n` tracks in the queue, by pressing "next". */
async function upcomingTitles(page: Page, n: number): Promise<string[]> {
  const titles: string[] = [];
  for (let i = 0; i < n; i++) {
    titles.push((await page.locator('#np-title').textContent()) ?? '');
    await page.locator('#next-btn').click();
  }
  return titles;
}

test('at the top level, shuffle covers the whole library', async ({ page, request }) => {
  const expected = await countTracks(request);
  await page.goto('/');
  await expectShuffle(page, null);
  await page.locator('#shuffle').click();
  expect(await shuffledCount(page)).toBe(expected);
  await expectShuffle(page, 'Music');
  await expect(page.locator('#icon-pause')).toBeVisible();
});

test('in a folder, shuffle covers it and all its subfolders', async ({ page, request }) => {
  const expected = await countTracks(request, ['Test Artist']);
  await page.goto('/#/Test%20Artist');
  await expect(page.locator('#play-all')).toBeHidden(); // no tracks directly in it
  await page.locator('#shuffle').click();
  expect(await shuffledCount(page)).toBe(expected);
  await expectShuffle(page, 'Music / Test Artist');
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-shuffle-on.png` });
  for (let i = 0; i < 5; i++) {
    await expect(page.locator('#np-sub')).toContainText('Test Artist');
    await page.locator('#next-btn').click();
  }
});

test('shuffle stays on (and labelled) while browsing other folders', async ({ page }) => {
  await page.goto('/#/Test%20Artist');
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  await page.goto('/#/Test%20Artist/2002%20-%20Second%20Album');
  await expectShuffle(page, 'Music / Test Artist');
});

test('turning shuffle off keeps the song playing, then continues its album in order', async ({ page }) => {
  await page.goto('/#/Test%20Artist');
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  // move to a First Album track that isn't the album's last one
  const title = page.locator('#np-title');
  for (let i = 0; i < 20; i++) {
    const sub = (await page.locator('#np-sub').textContent()) ?? '';
    const t = (await title.textContent()) ?? '';
    if (sub.includes('2001 - First Album') && t !== FIRST_ALBUM.at(-1)) break;
    await page.locator('#next-btn').click();
  }
  const current = (await title.textContent())!;
  const pos = FIRST_ALBUM.indexOf(current);
  expect(pos, `current track "${current}" is from the first album`).toBeGreaterThanOrEqual(0);

  await page.locator('#shuffle').click(); // off
  await expectShuffle(page, null);
  await expect(title).toHaveText(current);
  await expect(page.locator('#icon-pause')).toBeVisible(); // still playing
  await page.locator('#next-btn').click();
  await expect(title).toHaveText(FIRST_ALBUM[pos + 1]!);
});

test('playing a track from a list turns shuffle off', async ({ page }) => {
  await page.goto('/#/Test%20Artist/2001%20-%20First%20Album');
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  await expectShuffle(page, 'Music / Test Artist / 2001 - First Album');
  await page.locator('#list li[data-key]').nth(2).click();
  await expectShuffle(page, null);
  await expect(page.locator('#np-title')).toHaveText(FIRST_ALBUM[2]!);
});

test('reshuffling gives a different order', async ({ page }) => {
  await page.goto('/#/Test%20Artist');
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  const first = await upcomingTitles(page, 5);
  await page.locator('#shuffle').click(); // off
  await page.locator('#shuffle').click(); // on again
  await shuffledCount(page);
  const second = await upcomingTitles(page, 5);
  expect(second).not.toEqual(first);
});

test('shuffle uses the search index when it exists', async ({ page, request }) => {
  const expected = await countTracks(request, ['Test Artist']);
  await page.goto('/#/Test%20Artist');
  await page.locator('#search').fill('intermission'); // builds the index
  await expect(page.locator('#list li[data-key]').first()).toBeVisible({ timeout: 20000 });
  await page.locator('#search').fill('');
  await expect(page.locator('#shuffle')).toBeVisible();

  let listings = 0;
  page.on('request', (r) => { if (r.url().includes('/music/') && r.url().includes('/?k=')) listings++; });
  await page.locator('#shuffle').click();
  expect(await shuffledCount(page)).toBe(expected);
  expect(listings, 'no folder listings fetched: tracks came from the index').toBe(0);
});

test('turning shuffle on while a song plays keeps that song; the shuffle follows', async ({ page }) => {
  await page.goto('/#/Test%20Artist/2001%20-%20First%20Album');
  await page.locator('#list li[data-key]').nth(2).click();
  const title = page.locator('#np-title');
  await expect(title).toHaveText(FIRST_ALBUM[2]!);
  const src = await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.src);

  await page.goto('/#/Test%20Artist');
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  await expectShuffle(page, 'Music / Test Artist');
  // same song, not restarted, still playing
  await expect(title).toHaveText(FIRST_ALBUM[2]!);
  expect(await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.src)).toBe(src);
  await expect(page.locator('#icon-pause')).toBeVisible();

  // when it ends, the next track comes from the shuffle (not the album order),
  // and the song that was playing isn't repeated
  await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.dispatchEvent(new Event('ended')));
  await expect(title).not.toHaveText(FIRST_ALBUM[2]!);
  await expect(page.locator('#np-sub')).toContainText('Test Artist');
});

test('turning shuffle on with nothing playing starts right away', async ({ page }) => {
  await page.goto('/#/Test%20Artist');
  await expect(page.locator('#player')).toBeHidden();
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  await expect(page.locator('#player')).toBeVisible();
  await expect(page.locator('#icon-pause')).toBeVisible();
});

test('turning shuffle off on a song from outside the shuffled folder continues that song\'s album', async ({ page }) => {
  // a song from the first album is playing, then the second album is shuffled
  await page.goto('/#/Test%20Artist/2001%20-%20First%20Album');
  await page.locator('#list li[data-key]').nth(4).click();
  await page.goto('/#/Test%20Artist/2002%20-%20Second%20Album');
  await page.locator('#shuffle').click();
  await shuffledCount(page);
  await page.locator('#shuffle').click(); // off, before the song ended
  await expectShuffle(page, null);
  const title = page.locator('#np-title');
  await expect(title).toHaveText(FIRST_ALBUM[4]!);
  await page.locator('#audio').evaluate((a: HTMLAudioElement) => a.dispatchEvent(new Event('ended')));
  await expect(title).toHaveText(FIRST_ALBUM[5]!);
});
