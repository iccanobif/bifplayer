'use strict';

// ---------- config ----------

const AUDIO_EXT = ['mp3', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'wav'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp'];
const COVER_NAMES = ['cover', 'folder', 'front', 'album'];
const SETTINGS_KEY = 'bifplayer.settings';

const IS_DEV = ['localhost', '127.0.0.1'].includes(location.hostname);
const DEFAULT_BASE = IS_DEV ? 'http://localhost:8080/music/' : 'https://music.example.com/music/';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// ---------- dom ----------

const $ = (id) => document.getElementById(id);
const audio = $('audio');
const els = {
  crumbs: $('crumbs'), list: $('list'), status: $('status'),
  folderHead: $('folder-head'), folderCover: $('folder-cover'),
  folderTitle: $('folder-title'), folderMeta: $('folder-meta'), playAll: $('play-all'),
  player: $('player'), npCover: $('np-cover'), npTitle: $('np-title'), npSub: $('np-sub'),
  playBtn: $('play-btn'), iconPlay: $('icon-play'), iconPause: $('icon-pause'),
  prevBtn: $('prev-btn'), nextBtn: $('next-btn'),
  seek: $('seek'), tCur: $('t-cur'), tDur: $('t-dur'),
  settings: $('settings'), settingsForm: $('settings-form'), setBase: $('set-base'),
  setKey: $('set-key'), settingsError: $('settings-error'), settingsCancel: $('settings-cancel'),
  settingsBtn: $('settings-btn'), toast: $('toast'),
  search: $('search'), searchClear: $('search-clear'),
};

// ---------- settings ----------

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (s && s.base && s.key) return s;
  } catch { /* ignore */ }
  return null;
}

let settings = loadSettings();

function normalizeBase(url) {
  url = url.trim();
  return url.endsWith('/') ? url : url + '/';
}

// ---------- helpers ----------

function splitExt(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? [name.slice(0, i), name.slice(i + 1).toLowerCase()] : [name, ''];
}

// "01 - Intro" -> { num: "1", title: "Intro" }
function parseTrackName(name) {
  const [base] = splitExt(name);
  // require a separator so "26 Is Dancier Than 4" is not split into track 26
  const m = base.match(/^(\d{1,3})\s*[-._)]\s*(.+)$/);
  return m ? { num: String(Number(m[1])), title: m[2] } : { num: '', title: base };
}

// path = array of folder names; file = optional file name
function urlFor(path, file, s = settings) {
  const parts = path.map(encodeURIComponent);
  let u = s.base + parts.map((p) => p + '/').join('');
  if (file) u += encodeURIComponent(file);
  return u + '?k=' + encodeURIComponent(s.key);
}

function fmtTime(sec) {
  if (!Number.isFinite(sec)) return '0:00';
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

let toastTimer;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3500);
}

class HttpError extends Error {
  constructor(status) { super('HTTP ' + status); this.status = status; }
}

async function fetchListing(path, s = settings) {
  let res;
  try {
    res = await fetch(urlFor(path, null, s), { cache: 'no-cache' });
  } catch {
    throw new Error(navigator.onLine === false
      ? 'You are offline.'
      : 'Cannot reach the music server (network or CORS problem).');
  }
  if (!res.ok) throw new HttpError(res.status);
  return res.json();
}

// ---------- browsing ----------

// The current folder is kept in the URL hash: #/Artist/Album
function pathFromHash() {
  const h = location.hash.replace(/^#\/?/, '');
  if (!h) return [];
  try {
    return h.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return [];
  }
}

function hashFor(path) {
  return '#/' + path.map(encodeURIComponent).join('/');
}

let view = { path: [], tracks: [] };
let loadSeq = 0;

function setStatus(msg, isError = false) {
  els.status.textContent = msg || '';
  els.status.hidden = !msg;
  els.status.classList.toggle('error', isError);
}

function renderCrumbs(path) {
  els.crumbs.replaceChildren();
  const add = (label, p) => {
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

function pickCover(images) {
  if (!images.length) return null;
  const named = images.find((n) => COVER_NAMES.includes(splitExt(n)[0].toLowerCase()));
  return named || images[0];
}

// Split a JSON listing into sorted folders, tracks and the cover image name.
function classify(entries) {
  const dirs = [];
  const tracks = [];
  const images = [];
  let other = 0;
  for (const e of entries) {
    if (e.type === 'directory') { dirs.push(e.name); continue; }
    const [, ext] = splitExt(e.name);
    if (AUDIO_EXT.includes(ext)) tracks.push(e.name);
    else if (IMAGE_EXT.includes(ext)) images.push(e.name);
    else other++;
  }
  dirs.sort(collator.compare);
  tracks.sort(collator.compare);
  return { dirs, tracks, cover: pickCover(images), other };
}

// A track is { path: [folders], name, cover: image file name in the same folder | null }
const trackKey = (t) => [...t.path, t.name].join('/');
const coverUrl = (t) => (t.cover ? urlFor(t.path, t.cover) : null);

function dirLi(path, label = path[path.length - 1], sub = '') {
  const li = document.createElement('li');
  li.innerHTML = '<span class="ico">📁</span><span class="name"></span>';
  const name = li.querySelector('.name');
  name.textContent = label;
  if (sub) name.append(subLine(sub));
  li.addEventListener('click', () => {
    if (location.hash === hashFor(path)) clearSearch(); // same folder: no hashchange
    else location.hash = hashFor(path);
  });
  return li;
}

function trackLi(t, onClick, sub = '') {
  const { num, title } = parseTrackName(t.name);
  const li = document.createElement('li');
  li.dataset.key = trackKey(t);
  li.innerHTML = '<span class="ico"></span><span class="name"></span><span class="ext"></span>';
  li.querySelector('.ico').textContent = (!sub && num) || '♪';
  const name = li.querySelector('.name');
  name.textContent = title;
  if (sub) name.append(subLine(sub));
  li.querySelector('.ext').textContent = splitExt(t.name)[1];
  li.addEventListener('click', onClick);
  return li;
}

function subLine(text) {
  const d = document.createElement('div');
  d.className = 'sub';
  d.textContent = text;
  return d;
}

async function loadFolder(path) {
  const seq = ++loadSeq;
  renderCrumbs(path);
  els.list.replaceChildren();
  els.folderHead.hidden = true;
  setStatus('Loading…');

  let entries;
  try {
    entries = await fetchListing(path);
  } catch (e) {
    if (seq !== loadSeq) return;
    if (e.status === 403) {
      setStatus('Access denied: check the key in settings.', true);
      openSettings();
    } else if (e.status === 404) {
      setStatus('Folder not found.', true);
    } else {
      setStatus(e.message, true);
    }
    return;
  }
  if (seq !== loadSeq) return;

  const { dirs, tracks, cover, other } = classify(entries);
  view = { path, tracks: tracks.map((name) => ({ path, name, cover })) };
  const folderCover = cover ? urlFor(path, cover) : null;

  // header
  const showHead = path.length > 0 || tracks.length > 0;
  els.folderHead.hidden = !showHead;
  if (showHead) {
    els.folderTitle.textContent = path.length ? path[path.length - 1] : 'Music';
    els.folderCover.hidden = !folderCover;
    if (folderCover) els.folderCover.src = folderCover;
    const bits = [];
    if (dirs.length) bits.push(`${dirs.length} folder${dirs.length > 1 ? 's' : ''}`);
    if (tracks.length) bits.push(`${tracks.length} track${tracks.length > 1 ? 's' : ''}`);
    if (other) bits.push(`${other} other file${other > 1 ? 's' : ''} hidden`);
    els.folderMeta.textContent = bits.join(' · ');
    els.playAll.hidden = tracks.length === 0;
  }

  // list
  const frag = document.createDocumentFragment();
  for (const name of dirs) frag.append(dirLi([...path, name]));
  view.tracks.forEach((t, i) => frag.append(trackLi(t, () => playQueue(view.tracks, i))));
  els.list.append(frag);
  setStatus(dirs.length || tracks.length ? '' : 'This folder is empty.');
  markPlaying();
  window.scrollTo(0, 0);
}

function markPlaying() {
  const cur = queue[qIndex];
  const key = cur ? trackKey(cur) : null;
  for (const li of els.list.querySelectorAll('li[data-key]')) {
    li.classList.toggle('playing', li.dataset.key === key);
  }
}

// ---------- search ----------
// No server-side index: crawl all folders via the JSON listings once, keep the
// result in localStorage, and filter it locally.

const INDEX_KEY = 'bifplayer.index';
const CRAWL_CONCURRENCY = 6;
const MAX_RESULTS = 300;

let index = null;        // { base, builtAt, dirs: [path...], tracks: [track...] }
let indexing = null;     // Promise while a crawl is running

function loadIndex() {
  try {
    const i = JSON.parse(localStorage.getItem(INDEX_KEY));
    if (i && i.base === settings.base) return i;
  } catch { /* ignore */ }
  return null;
}

async function buildIndex(onProgress) {
  const dirs = [];
  const tracks = [];
  const pending = [[]];
  let active = 0;
  let failed = 0;
  let done = 0;

  await new Promise((resolve) => {
    const pump = () => {
      if (!pending.length && !active) { resolve(); return; }
      while (active < CRAWL_CONCURRENCY && pending.length) {
        const path = pending.shift();
        active++;
        fetchListing(path).then((entries) => {
          const c = classify(entries);
          for (const name of c.dirs) {
            const p = [...path, name];
            dirs.push(p);
            pending.push(p);
          }
          for (const name of c.tracks) tracks.push({ path, name, cover: c.cover });
        }, () => { failed++; }).finally(() => {
          active--;
          done++;
          onProgress(done, tracks.length);
          pump();
        });
      }
    };
    pump();
  });

  const idx = { base: settings.base, builtAt: Date.now(), dirs, tracks, failed };
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    console.warn('Search index too big for localStorage; it will be rebuilt next time.');
  }
  return idx;
}

function ensureIndex(force = false) {
  if (!force && index) return Promise.resolve(index);
  if (!indexing) {
    indexing = buildIndex((folders, tracks) => {
      if (isSearching()) setStatus(`Indexing library… ${folders} folders, ${tracks} tracks`);
    }).then((i) => { index = i; return i; }).finally(() => { indexing = null; });
  }
  return indexing;
}

const norm = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const isSearching = () => els.search.value.trim() !== '';

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

let searchSeq = 0;

async function runSearch() {
  const q = els.search.value.trim();
  els.searchClear.hidden = !q;
  if (!q) { loadFolder(pathFromHash()); return; }

  const seq = ++searchSeq;
  ++loadSeq; // cancel any folder load in flight
  els.folderHead.hidden = true;
  els.list.replaceChildren();
  if (!index) setStatus('Indexing library…');

  const idx = await ensureIndex();
  if (seq !== searchSeq || !isSearching()) return;

  const words = norm(q).split(/\s+/).filter(Boolean);
  const matches = (str) => { const n = norm(str); return words.every((w) => n.includes(w)); };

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
  refresh.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    index = null;
    localStorage.removeItem(INDEX_KEY);
    runSearch();
  });
  head.append(refresh);
  frag.append(head);

  for (const p of dirHits.slice(0, MAX_RESULTS)) {
    frag.append(dirLi(p, p[p.length - 1], p.slice(0, -1).join(' / ')));
  }
  const shown = trackHits.slice(0, MAX_RESULTS);
  shown.forEach((t, i) => {
    frag.append(trackLi(t, () => playQueue(shown, i), t.path.join(' / ') || 'Music'));
  });
  els.list.append(frag);
  const truncated = dirHits.length > MAX_RESULTS || trackHits.length > MAX_RESULTS;
  setStatus(!dirHits.length && !trackHits.length ? 'No matches.'
    : truncated ? `Showing the first ${MAX_RESULTS} of each; refine the search.` : '');
  markPlaying();
  window.scrollTo(0, 0);
}

let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 200);
});
els.search.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(); els.search.blur(); }
  if (e.key === 'Escape') clearSearch();
});
els.searchClear.addEventListener('click', clearSearch);

function clearSearch() {
  if (!isSearching()) return;
  els.search.value = '';
  runSearch();
}

// ---------- playback ----------

let queue = [];
let qIndex = -1;

function playQueue(tracks, i) {
  queue = tracks.slice();
  playIndex(i);
}

function trackMeta(t) {
  const { title } = parseTrackName(t.name);
  const album = t.path[t.path.length - 1] || '';
  const artist = t.path.length >= 2 ? t.path[t.path.length - 2] : '';
  return { title, album, artist };
}

function playIndex(i) {
  if (i < 0 || i >= queue.length) return;
  qIndex = i;
  const t = queue[i];
  const meta = trackMeta(t);

  audio.src = urlFor(t.path, t.name);
  audio.play().catch((e) => {
    // NotAllowedError = autoplay blocked; the user can press play.
    if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') console.warn(e);
  });

  els.player.hidden = false;
  els.npTitle.textContent = meta.title;
  els.npSub.textContent = [meta.artist, meta.album].filter(Boolean).join(' — ');
  const cover = coverUrl(t);
  if (cover) els.npCover.src = cover;
  else els.npCover.removeAttribute('src');
  els.seek.value = 0;
  els.seek.max = 0;
  els.tCur.textContent = '0:00';
  els.tDur.textContent = '0:00';

  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      artwork: cover ? [{ src: cover }] : [],
    });
  }
  markPlaying();
}

function next() { if (qIndex < queue.length - 1) playIndex(qIndex + 1); }
function prev() {
  if (audio.currentTime > 3 || qIndex === 0) audio.currentTime = 0;
  else playIndex(qIndex - 1);
}
function togglePlay() {
  if (!audio.src) return;
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
}

function updatePlayIcon() {
  const playing = !audio.paused;
  els.iconPlay.hidden = playing;
  els.iconPause.hidden = !playing;
  els.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
}

let seeking = false;
let lastPositionUpdate = 0;

function updatePosition() {
  const d = audio.duration;
  if (Number.isFinite(d)) {
    els.seek.max = d;
    els.tDur.textContent = fmtTime(d);
  }
  if (!seeking) {
    els.seek.value = audio.currentTime;
    els.tCur.textContent = fmtTime(audio.currentTime);
  }
  const now = Date.now();
  if ('mediaSession' in navigator && Number.isFinite(d) && now - lastPositionUpdate > 1000) {
    lastPositionUpdate = now;
    try {
      navigator.mediaSession.setPositionState({
        duration: d, position: Math.min(audio.currentTime, d), playbackRate: audio.playbackRate,
      });
    } catch { /* ignore */ }
  }
}

audio.addEventListener('play', updatePlayIcon);
audio.addEventListener('pause', updatePlayIcon);
audio.addEventListener('timeupdate', updatePosition);
audio.addEventListener('durationchange', updatePosition);
audio.addEventListener('loadedmetadata', updatePosition);
audio.addEventListener('ended', next);
audio.addEventListener('error', () => {
  const t = queue[qIndex];
  if (!t) return;
  toast(`Can't play "${t.name}" (unsupported format or network error)`);
  setTimeout(next, 1500);
});

els.playBtn.addEventListener('click', togglePlay);
els.nextBtn.addEventListener('click', next);
els.prevBtn.addEventListener('click', prev);
els.playAll.addEventListener('click', () => playQueue(view.tracks, 0));

els.seek.addEventListener('input', () => {
  seeking = true;
  els.tCur.textContent = fmtTime(Number(els.seek.value));
});
els.seek.addEventListener('change', () => {
  audio.currentTime = Number(els.seek.value);
  seeking = false;
});

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* unsupported */ } };
  set('play', () => audio.play());
  set('pause', () => audio.pause());
  set('previoustrack', prev);
  set('nexttrack', next);
  set('seekto', (d) => { audio.currentTime = d.seekTime; });
  set('seekbackward', (d) => { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); });
  set('seekforward', (d) => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset || 10)); });
}

// ---------- settings dialog ----------

function openSettings() {
  els.setBase.value = settings ? settings.base : DEFAULT_BASE;
  els.setKey.value = settings ? settings.key : '';
  els.settingsError.hidden = true;
  els.settingsCancel.hidden = !settings;
  if (!els.settings.open) els.settings.showModal();
}

els.settingsBtn.addEventListener('click', openSettings);
els.settingsCancel.addEventListener('click', () => els.settings.close());
els.settings.addEventListener('cancel', (e) => { if (!settings) e.preventDefault(); });

els.settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const candidate = { base: normalizeBase(els.setBase.value), key: els.setKey.value.trim() };
  els.settingsError.hidden = true;
  try {
    await fetchListing([], candidate);
  } catch (err) {
    els.settingsError.textContent = err.status === 403 ? 'Wrong key.'
      : err.status ? `Server answered ${err.status}.` : err.message;
    els.settingsError.hidden = false;
    return;
  }
  settings = candidate;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  index = loadIndex();
  els.settings.close();
  loadFolder(pathFromHash());
});

// ---------- boot ----------

window.addEventListener('hashchange', () => {
  if (!settings) return;
  els.search.value = '';
  els.searchClear.hidden = true;
  loadFolder(pathFromHash());
});

if (settings) { index = loadIndex(); loadFolder(pathFromHash()); }
else { renderCrumbs([]); openSettings(); }

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
}
