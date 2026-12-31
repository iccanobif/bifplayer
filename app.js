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

let view = { path: [], tracks: [], cover: null };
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

  const coverName = pickCover(images);
  view = {
    path,
    tracks: tracks.map((name) => ({ path, name })),
    cover: coverName ? urlFor(path, coverName) : null,
  };

  // header
  const showHead = path.length > 0 || tracks.length > 0;
  els.folderHead.hidden = !showHead;
  if (showHead) {
    els.folderTitle.textContent = path.length ? path[path.length - 1] : 'Music';
    els.folderCover.hidden = !view.cover;
    if (view.cover) els.folderCover.src = view.cover;
    const bits = [];
    if (dirs.length) bits.push(`${dirs.length} folder${dirs.length > 1 ? 's' : ''}`);
    if (tracks.length) bits.push(`${tracks.length} track${tracks.length > 1 ? 's' : ''}`);
    if (other) bits.push(`${other} other file${other > 1 ? 's' : ''} hidden`);
    els.folderMeta.textContent = bits.join(' · ');
    els.playAll.hidden = tracks.length === 0;
  }

  // list
  const frag = document.createDocumentFragment();
  for (const name of dirs) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="ico">📁</span><span class="name"></span>';
    li.querySelector('.name').textContent = name;
    li.addEventListener('click', () => { location.hash = hashFor([...path, name]); });
    frag.append(li);
  }
  view.tracks.forEach((t, i) => {
    const { num, title } = parseTrackName(t.name);
    const li = document.createElement('li');
    li.dataset.name = t.name;
    li.innerHTML = '<span class="ico"></span><span class="name"></span><span class="ext"></span>';
    li.querySelector('.ico').textContent = num || '♪';
    li.querySelector('.name').textContent = title;
    li.querySelector('.ext').textContent = splitExt(t.name)[1];
    li.addEventListener('click', () => playQueue(view.tracks, i, view.cover));
    frag.append(li);
  });
  els.list.append(frag);
  setStatus(dirs.length || tracks.length ? '' : 'This folder is empty.');
  markPlaying();
  window.scrollTo(0, 0);
}

function markPlaying() {
  const cur = queue[qIndex];
  for (const li of els.list.querySelectorAll('li[data-name]')) {
    const on = !!cur && cur.name === li.dataset.name &&
      cur.path.join('/') === view.path.join('/');
    li.classList.toggle('playing', on);
  }
}

// ---------- playback ----------

let queue = [];
let qIndex = -1;
let queueCover = null;

function playQueue(tracks, index, cover) {
  queue = tracks.slice();
  queueCover = cover;
  playIndex(index);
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
  if (queueCover) els.npCover.src = queueCover;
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
      artwork: queueCover ? [{ src: queueCover }] : [],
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
els.playAll.addEventListener('click', () => playQueue(view.tracks, 0, view.cover));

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
  els.settings.close();
  loadFolder(pathFromHash());
});

// ---------- boot ----------

window.addEventListener('hashchange', () => { if (settings) loadFolder(pathFromHash()); });

if (settings) loadFolder(pathFromHash());
else { renderCrumbs([]); openSettings(); }

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
}
