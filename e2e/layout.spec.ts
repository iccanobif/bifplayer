import { expect, test, type Page } from '@playwright/test';

// Mobile layout checks: the player bar must stay fully on screen and the page
// must never be wider than the viewport, in every view and scroll position.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('bifplayer.settings', JSON.stringify({
      base: 'http://localhost:8080/music/',
      key: 'devkey',
    }));
  });
});

async function checkLayout(page: Page, shot: string): Promise<void> {
  // The document itself must never scroll (only <main> does): try anyway.
  await page.evaluate(() => window.scrollTo(0, 99999));
  await page.waitForTimeout(300); // let layout settle after scroll/clicks
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${shot}.png` });
  const m = await page.evaluate(() => {
    const player = document.getElementById('player')!;
    const r = player.getBoundingClientRect();
    const de = document.documentElement;
    return {
      windowScrollY: window.scrollY,
      hidden: player.hidden,
      top: r.top,
      bottom: r.bottom,
      innerHeight: window.innerHeight,
      scrollWidth: de.scrollWidth,
      clientWidth: de.clientWidth,
      // anything sticking out to the right
      wide: [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((e) => e.offsetParent !== null && e.getBoundingClientRect().right > de.clientWidth + 1)
        .slice(0, 5)
        .map((e) => `${e.tagName.toLowerCase()}#${e.id}.${e.className} right=${Math.round(e.getBoundingClientRect().right)}`),
    };
  });
  const ctx = JSON.stringify(m);
  expect(m.windowScrollY, `document scrolled: ${ctx}`).toBe(0);
  expect(m.scrollWidth, `horizontal overflow: ${ctx}`).toBeLessThanOrEqual(m.clientWidth);
  expect(m.hidden, 'player hidden').toBe(false);
  expect(m.top, `player above viewport: ${ctx}`).toBeGreaterThanOrEqual(0);
  expect(m.bottom, `player below viewport: ${ctx}`).toBeLessThanOrEqual(m.innerHeight + 0.5);
}

async function scrollToBottom(page: Page): Promise<void> {
  const main = page.locator('#main');
  await main.evaluate((m) => { m.scrollTop = m.scrollHeight; });
  // Also scroll with real input events where supported (Chromium, Firefox; Playwright's
  // mobile WebKit has no wheel/touch-scroll support).
  if (['pixel', 'firefox'].includes(test.info().project.name)) {
    await main.hover();
    await page.mouse.wheel(0, 5000);
  }
}

test('album folder: player stays on screen', async ({ page }) => {
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  await checkLayout(page, 'album-top');
  await scrollToBottom(page);
  await checkLayout(page, 'album-bottom');
});

test('root folder with long names: player stays on screen', async ({ page }) => {
  await page.goto('/');
  await page.locator('#list li[data-key]').first().click();
  await checkLayout(page, 'root-top');
  await scrollToBottom(page);
  await checkLayout(page, 'root-bottom');
});

test('search results: player stays on screen', async ({ page }) => {
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  await page.locator('#search').fill('intermission');
  await expect(page.locator('#list li[data-key]').first()).toBeVisible({ timeout: 15000 });
  await checkLayout(page, 'search');
  await page.locator('#search').fill('');
  await expect(page.locator('#folder-head')).toBeVisible();
  await checkLayout(page, 'after-search');
});

test('navigating folders while playing: player stays on screen', async ({ page }) => {
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  await scrollToBottom(page);
  await page.locator('#crumbs a').nth(1).click(); // up to "Positive Suicide"
  await expect(page.locator('#folder-title')).toHaveText('Positive Suicide');
  await checkLayout(page, 'parent-folder');
});

test('viewport height changes (browser bars, keyboard): player stays on screen', async ({ page }) => {
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  const vp = page.viewportSize()!;
  // address bar collapsing / expanding, on-screen keyboard opening
  for (const [i, h] of [vp.height + 80, vp.height - 300, vp.height].entries()) {
    await page.setViewportSize({ width: vp.width, height: h });
    await scrollToBottom(page);
    await checkLayout(page, `resize-${i}`);
  }
});

test('focusing search with the list scrolled: player stays on screen', async ({ page }) => {
  await page.goto('/');
  await page.locator('#list li[data-key]').first().click();
  await scrollToBottom(page);
  await page.locator('#search').focus();
  await checkLayout(page, 'search-focused');
  await page.locator('#search').blur();
  await checkLayout(page, 'search-blurred');
});

test('the last list item can be scrolled fully into view above the player', async ({ page }) => {
  await page.goto('/#/Positive%20Suicide/2008%20-%20Positive%20Suicide');
  await page.locator('#list li[data-key]').first().click();
  await scrollToBottom(page);
  await page.waitForTimeout(300);
  const last = await page.locator('#list li').last().boundingBox();
  const player = await page.locator('#player').boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(player!.y + 0.5);
});
