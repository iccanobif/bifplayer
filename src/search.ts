// Library-wide search. There is no server-side index: crawl all folders via the
// JSON listings once, keep the result in localStorage, and filter it locally.

import { classify, fetchListing } from './api';
import { CRAWL_CONCURRENCY, INDEX_KEY, MAX_RESULTS } from './config';
import { cancelFolderLoad, dirLi, loadFolder, markPlaying, pathFromHash, trackLi } from './browse';
import { els, setStatus } from './dom';
import { playQueue } from './player';
import { getSettings, requireSettings } from './settings';
import type { Track } from './types';

interface SearchIndex {
  base: string;
  builtAt: number;
  dirs: string[][];
  tracks: Track[];
  failed: number;
}

let index: SearchIndex | null = null;
let indexing: Promise<SearchIndex> | null = null;

/** (Re)load the cached index for the current server; call after settings change. */
export function loadIndex(): void {
  index = null;
  const s = getSettings();
  if (!s) return;
  try {
    const i = JSON.parse(localStorage.getItem(INDEX_KEY) ?? 'null') as SearchIndex | null;
    if (i && i.base === s.base && Array.isArray(i.tracks)) index = i;
  } catch { /* ignore */ }
}

async function buildIndex(onProgress: (folders: number, tracks: number) => void): Promise<SearchIndex> {
  const dirs: string[][] = [];
  const tracks: Track[] = [];
  const pending: string[][] = [[]];
  let active = 0;
  let failed = 0;
  let done = 0;

  await new Promise<void>((resolve) => {
    const pump = () => {
      if (!pending.length && !active) { resolve(); return; }
      while (active < CRAWL_CONCURRENCY && pending.length) {
        const path = pending.shift()!;
        active++;
        fetchListing(path)
          .then((entries) => {
            const c = classify(entries);
            for (const name of c.dirs) {
              const p = [...path, name];
              dirs.push(p);
              pending.push(p);
            }
            for (const name of c.tracks) tracks.push({ path, name, cover: c.cover });
          }, () => { failed++; })
          .finally(() => {
            active--;
            done++;
            onProgress(done, tracks.length);
            pump();
          });
      }
    };
    pump();
  });

  const idx: SearchIndex = { base: requireSettings().base, builtAt: Date.now(), dirs, tracks, failed };
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    console.warn('Search index too big for localStorage; it will be rebuilt next time.');
  }
  return idx;
}

function ensureIndex(): Promise<SearchIndex> {
  if (index) return Promise.resolve(index);
  indexing ??= buildIndex((folders, tracks) => {
    if (isSearching()) setStatus(`Indexing library… ${folders} folders, ${tracks} tracks`);
  })
    .then((i) => (index = i))
    .finally(() => { indexing = null; });
  return indexing;
}

const norm = (s: string): string => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const isSearching = (): boolean => els.search.value.trim() !== '';

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

let searchSeq = 0;

async function runSearch(): Promise<void> {
  const q = els.search.value.trim();
  els.searchClear.hidden = !q;
  if (!q) { void loadFolder(pathFromHash()); return; }

  const seq = ++searchSeq;
  cancelFolderLoad();
  els.folderHead.hidden = true;
  els.list.replaceChildren();
  if (!index) setStatus('Indexing library…');

  const idx = await ensureIndex();
  if (seq !== searchSeq || !isSearching()) return;

  const words = norm(q).split(/\s+/).filter(Boolean);
  const matches = (str: string) => { const n = norm(str); return words.every((w) => n.includes(w)); };

  const dirHits = idx.dirs.filter((p) => matches(p.join(' / ')));
  const trackHits = idx.tracks.filter((t) => matches([...t.path, t.name].join(' / ')));

  const frag = document.createDocumentFragment();
  const head = document.createElement('li');
  head.className = 'search-meta';
  head.textContent = `${dirHits.length} folders, ${trackHits.length} tracks · ` +
    `index of ${idx.tracks.length} tracks, built ${ago(idx.builtAt)} · `;
  const refresh = document.createElement('a');
  refresh.href = '#';
  refresh.textContent = 'refresh';
  refresh.addEventListener('click', (e) => {
    e.preventDefault();
    index = null;
    localStorage.removeItem(INDEX_KEY);
    void runSearch();
  });
  head.append(refresh);
  frag.append(head);

  for (const p of dirHits.slice(0, MAX_RESULTS)) frag.append(dirLi(p, p.slice(0, -1).join(' / ')));
  const shown = trackHits.slice(0, MAX_RESULTS);
  shown.forEach((t, i) => {
    frag.append(trackLi(t, () => playQueue(shown, i), t.path.join(' / ') || 'Music'));
  });
  els.list.append(frag);

  const truncated = dirHits.length > MAX_RESULTS || trackHits.length > MAX_RESULTS;
  setStatus(!dirHits.length && !trackHits.length ? 'No matches.'
    : truncated ? `Showing the first ${MAX_RESULTS} of each; refine the search.` : '');
  markPlaying();
  els.main.scrollTop = 0;
}

/** Empty the search box without re-rendering (the caller renders a folder). */
export function resetSearchBox(): void {
  els.search.value = '';
  els.searchClear.hidden = true;
  searchSeq++;
}

export function initSearch(): void {
  let timer: number | undefined;
  els.search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void runSearch(), 200);
  });
  els.search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { clearTimeout(timer); void runSearch(); els.search.blur(); }
    if (e.key === 'Escape' && isSearching()) { els.search.value = ''; void runSearch(); }
  });
  els.searchClear.addEventListener('click', () => { els.search.value = ''; void runSearch(); });
}
