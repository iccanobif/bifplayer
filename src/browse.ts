// Folder browsing: URL hash routing, breadcrumbs, list rendering.

import { HttpError, classify, fetchListing, parseTrackName, splitExt, trackKey, urlFor } from './api';
import { els, setStatus } from './dom';
import { currentTrack, onTrackChange, playQueue } from './player';
import { openSettings } from './settingsDialog';
import type { Track } from './types';

// ---- routing: the current folder lives in the hash, e.g. #/Artist/Album ----

export function pathFromHash(): string[] {
  const h = location.hash.replace(/^#\/?/, '');
  if (!h) return [];
  try {
    return h.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return [];
  }
}

export const hashFor = (path: string[]): string => '#/' + path.map(encodeURIComponent).join('/');

/** Go to a folder; re-renders even if it is already the current one. */
export function navigate(path: string[]): void {
  const h = hashFor(path);
  if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = h;
}

// ---- list items ----

function subLine(text: string): HTMLElement {
  const d = document.createElement('div');
  d.className = 'sub';
  d.textContent = text;
  return d;
}

export function dirLi(path: string[], sub = ''): HTMLLIElement {
  const li = document.createElement('li');
  li.innerHTML = '<span class="ico">📁</span><span class="name"></span>';
  const name = li.querySelector('.name')!;
  name.textContent = path.at(-1) ?? 'Music';
  if (sub) name.append(subLine(sub));
  li.addEventListener('click', () => navigate(path));
  return li;
}

export function trackLi(t: Track, onClick: () => void, sub = ''): HTMLLIElement {
  const { num, title } = parseTrackName(t.name);
  const li = document.createElement('li');
  li.dataset.key = trackKey(t);
  li.innerHTML = '<span class="ico"></span><span class="name"></span><span class="ext"></span>';
  li.querySelector('.ico')!.textContent = (!sub && num) || '♪';
  const name = li.querySelector('.name')!;
  name.textContent = title;
  if (sub) name.append(subLine(sub));
  li.querySelector('.ext')!.textContent = splitExt(t.name)[1];
  li.addEventListener('click', onClick);
  return li;
}

export function markPlaying(): void {
  const cur = currentTrack();
  const key = cur ? trackKey(cur) : null;
  for (const li of els.list.querySelectorAll<HTMLLIElement>('li[data-key]')) {
    li.classList.toggle('playing', li.dataset.key === key);
  }
}

// ---- breadcrumbs ----

function renderCrumbs(path: string[]): void {
  els.crumbs.replaceChildren();
  const add = (label: string, p: string[]) => {
    const a = document.createElement('a');
    a.href = hashFor(p);
    a.textContent = label;
    els.crumbs.append(a);
  };
  add('Music', []);
  path.forEach((name, i) => {
    const sep = document.createElement('span');
    sep.className = 'sep';
    sep.textContent = '/';
    els.crumbs.append(sep);
    add(name, path.slice(0, i + 1));
  });
  els.crumbs.scrollLeft = els.crumbs.scrollWidth;
}

/** The folder currently shown (from the URL hash). */
export const currentFolder = (): string[] => pathFromHash();

/** Header for the not-yet-configured state. */
export const renderEmpty = (): void => renderCrumbs([]);

// ---- folder view ----

let view: { path: string[]; tracks: Track[] } = { path: [], tracks: [] };
let loadSeq = 0;

/** Invalidate any folder load in flight (e.g. when search takes over the list). */
export function cancelFolderLoad(): void {
  loadSeq++;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export async function loadFolder(path: string[]): Promise<void> {
  const seq = ++loadSeq;
  renderCrumbs(path);
  els.list.replaceChildren();
  els.folderHead.hidden = true;
  setStatus('Loading…');

  let listing;
  try {
    listing = classify(await fetchListing(path));
  } catch (e) {
    if (seq !== loadSeq) return;
    if (e instanceof HttpError && e.status === 403) {
      setStatus('Access denied: check the key in settings.', true);
      openSettings();
    } else if (e instanceof HttpError && e.status === 404) {
      setStatus('Folder not found.', true);
    } else {
      setStatus(e instanceof Error ? e.message : String(e), true);
    }
    return;
  }
  if (seq !== loadSeq) return;

  const { dirs, tracks, cover, other } = listing;
  view = { path, tracks: tracks.map((name) => ({ path, name, cover })) };
  const folderCover = cover ? urlFor(path, cover) : null;

  const showHead = path.length > 0 || tracks.length > 0 || dirs.length > 0;
  els.folderHead.hidden = !showHead;
  if (showHead) {
    els.folderTitle.textContent = path.at(-1) ?? 'Music';
    els.folderCover.hidden = !folderCover;
    if (folderCover) els.folderCover.src = folderCover;
    const bits: string[] = [];
    if (dirs.length) bits.push(plural(dirs.length, 'folder'));
    if (tracks.length) bits.push(plural(tracks.length, 'track'));
    if (other) bits.push(plural(other, 'other file') + ' hidden');
    els.folderMeta.textContent = bits.join(' · ');
    els.playAll.hidden = tracks.length === 0;
    // Shuffle covers subfolders too, so it's useful even without direct tracks.
    els.shuffle.hidden = tracks.length === 0 && dirs.length === 0;
  }

  const frag = document.createDocumentFragment();
  for (const name of dirs) frag.append(dirLi([...path, name]));
  view.tracks.forEach((t, i) => frag.append(trackLi(t, () => playQueue(view.tracks, i))));
  els.list.append(frag);
  setStatus(dirs.length || tracks.length ? '' : 'This folder is empty.');
  markPlaying();
  els.main.scrollTop = 0;
}

export function initBrowse(): void {
  els.playAll.addEventListener('click', () => playQueue(view.tracks, 0));
  onTrackChange(markPlaying);
}
