import type { APIRequestContext, Page } from '@playwright/test';

/** The fixed test library (e2e/fixtures/music), served by the `fixtures` container. */
export const MUSIC = 'http://fixtures:8080/music/';
export const KEY = 'devkey';

/** Pre-configure the app to use the test library. */
export async function useTestLibrary(page: Page): Promise<void> {
  await page.addInitScript(([base, key]) => {
    localStorage.setItem('bifplayer.settings', JSON.stringify({ base, key }));
  }, [MUSIC, KEY]);
}

/**
 * Fake playback at the HTMLMediaElement level: nothing is loaded, and
 * play()/pause()/paused behave like a real player and fire the same events,
 * which is all the UI listens to. Real audio support differs between the
 * test browsers (see media.spec.ts for real decoding checks).
 */
export async function fakePlayback(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const playing = new WeakSet<HTMLMediaElement>();
    // Don't actually load media: no codec errors / auto-skips in the tests.
    const srcs = new WeakMap<HTMLMediaElement, string>();
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      get(this: HTMLMediaElement) { return srcs.get(this) ?? ''; },
      set(this: HTMLMediaElement, v: string) { srcs.set(this, v); },
    });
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
}

// Keep in sync with AUDIO_EXT in src/config.ts (which can't be imported here:
// it reads `location` at load time).
const AUDIO_EXT = ['mp3', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'wav', 'webm', 'mp4'];

/** Count audio files under a folder, straight from the server listings. */
export async function countTracks(request: APIRequestContext, path: string[] = []): Promise<number> {
  const url = MUSIC + path.map((p) => encodeURIComponent(p) + '/').join('') + '?k=' + KEY;
  const entries = (await (await request.get(url)).json()) as Array<{ name: string; type: string }>;
  let n = 0;
  for (const e of entries) {
    if (e.type === 'directory') n += await countTracks(request, [...path, e.name]);
    else if (AUDIO_EXT.includes(e.name.split('.').pop()!.toLowerCase())) n++;
  }
  return n;
}
