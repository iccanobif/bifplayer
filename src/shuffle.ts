// Shuffle mode: the Shuffle button turns it on for the visible folder and all
// its subfolders (the whole library at the top level), or off again.
// While it's on, the player bar shows "Shuffling through <path>".

import { trackKey } from './api';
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
    shuffledTracks = shuffled(tracks);
    playQueue(shuffledTracks, 0, root);
    toast(`Shuffling ${tracks.length} track${tracks.length === 1 ? '' : 's'}`);
  } finally {
    busy = false;
    btn.disabled = false;
    btn.textContent = BUTTON_LABEL;
  }
}

/** Keep the current track playing; continue through its folder in order. */
function turnOff(): void {
  const cur = currentTrack();
  if (!cur) { replaceQueue([], -1); return; }
  const folder = cur.path.join('/');
  const album = shuffledTracks
    .filter((t) => t.path.join('/') === folder)
    .sort((a, b) => collator.compare(a.name, b.name));
  const i = album.findIndex((t) => trackKey(t) === trackKey(cur));
  replaceQueue(album, i);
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
    if (getShuffleRoot() !== null) turnOff();
    else void turnOn();
  });
  onQueueChange(render);
  render();
}
