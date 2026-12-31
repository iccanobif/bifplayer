// Shuffle mode: the Shuffle button turns it on for the visible folder and all
// its subfolders (the whole library at the top level), or off again.
// While it's on, the player bar shows "Shuffling through <path>".
// Toggling never interrupts the current song: the new order (shuffled, or
// the song's album in order) takes over when it ends.

import { classify, fetchListing, trackKey } from './api';
import { currentFolder } from './browse';
import { els, toast } from './dom';
import { crawl, isUnder } from './library';
import { currentTrack, getShuffleRoot, onQueueChange, playQueue, replaceQueue } from './player';
import { getIndex } from './search';
import type { Track } from './types';

const BUTTON_LABEL = '🔀 Shuffle';
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Fisher–Yates shuffle (returns a new array). */
export function shuffled<T>(items: readonly T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** All tracks under `root`: from the search index when there is one, else by crawling. */
async function collect(root: string[], onProgress: (tracks: number) => void): Promise<Track[]> {
  const fromIndex = getIndex()?.tracks.filter((t) => isUnder(t.path, root)) ?? [];
  // An empty result may just mean the index predates this folder: crawl it.
  if (fromIndex.length) return fromIndex;
  return (await crawl(root, (_folders, tracks) => onProgress(tracks))).tracks;
}

/** Tracks of the shuffle queue, kept to rebuild an in-order queue when turning off. */
let shuffledTracks: Track[] = [];
let busy = false;

async function turnOn(): Promise<void> {
  const root = currentFolder();
  const btn = els.shuffle;
  busy = true;
  btn.disabled = true;
  btn.textContent = 'Collecting…';
  try {
    const tracks = await collect(root, (n) => { btn.textContent = `Collecting… ${n}`; });
    if (!tracks.length) {
      toast('No tracks found here.');
      return;
    }
    const cur = currentTrack();
    if (cur) {
      // Don't interrupt the current song: it stays first, the shuffled
      // tracks follow when it ends (or on "next").
      const key = trackKey(cur);
      shuffledTracks = [cur, ...shuffled(tracks.filter((t) => trackKey(t) !== key))];
      replaceQueue(shuffledTracks, 0, root);
    } else {
      shuffledTracks = shuffled(tracks);
      playQueue(shuffledTracks, 0, root);
    }
    toast(`Shuffling ${tracks.length} track${tracks.length === 1 ? '' : 's'}`);
  } finally {
    busy = false;
    btn.disabled = false;
    btn.textContent = BUTTON_LABEL;
  }
}

/** Keep the current track playing; continue through its folder in order. */
async function turnOff(): Promise<void> {
  const cur = currentTrack();
  const root = getShuffleRoot();
  if (!cur || root === null) { replaceQueue([], -1); return; }
  let album: Track[];
  if (isUnder(cur.path, root)) {
    // all of its folder's tracks are in the shuffle
    const folder = cur.path.join('/');
    album = shuffledTracks
      .filter((t) => t.path.join('/') === folder)
      .sort((a, b) => collator.compare(a.name, b.name));
  } else {
    // a song from elsewhere that was playing when shuffle was turned on
    try {
      const c = classify(await fetchListing(cur.path));
      album = c.tracks.map((name) => ({ path: cur.path, name, cover: c.cover }));
    } catch {
      album = [cur];
    }
  }
  let i = album.findIndex((t) => trackKey(t) === trackKey(cur));
  if (i < 0) { album = [cur]; i = 0; }
  // the user may have started something else meanwhile
  if (currentTrack() === cur) replaceQueue(album, i);
}

function render(): void {
  const root = getShuffleRoot();
  const on = root !== null;
  els.shuffle.setAttribute('aria-pressed', String(on));
  els.shuffleInfo.hidden = !on;
  els.shuffleInfo.textContent = on ? `🔀 Shuffling through ${['Music', ...root].join(' / ')}` : '';
}

export function initShuffle(): void {
  els.shuffle.addEventListener('click', () => {
    if (busy) return;
    if (getShuffleRoot() !== null) void turnOff();
    else void turnOn();
  });
  onQueueChange(render);
  render();
}
