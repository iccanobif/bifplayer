// Playback: queue, <audio> element, player bar, Media Session (lock screen).

import { coverUrl, trackMeta, trackUrl } from './api';
import { els, toast } from './dom';
import type { Track } from './types';

const audio = els.audio;
let queue: Track[] = [];
let qIndex = -1;
const listeners: Array<(t: Track | null) => void> = [];

export const currentTrack = (): Track | null => queue[qIndex] ?? null;

export function onTrackChange(fn: (t: Track | null) => void): void {
  listeners.push(fn);
}

/** Folder being shuffled (null = shuffle off; [] = the whole library). */
let shuffleRoot: string[] | null = null;
const queueListeners: Array<() => void> = [];

export const getShuffleRoot = (): string[] | null => shuffleRoot;

/** Called whenever the queue is replaced (e.g. shuffle turned on/off). */
export function onQueueChange(fn: () => void): void {
  queueListeners.push(fn);
}

/** Replace the queue and start playing `index`. Pass `shuffle` for a shuffled queue. */
export function playQueue(tracks: Track[], index: number, shuffle: string[] | null = null): void {
  queue = tracks.slice();
  shuffleRoot = shuffle;
  for (const fn of queueListeners) fn();
  playIndex(index);
}

/**
 * Replace the queue without interrupting the current track, which must be at
 * `tracks[index]`: it keeps playing, and "next" / the end of the song moves
 * on through the new queue.
 */
export function replaceQueue(tracks: Track[], index: number, shuffle: string[] | null = null): void {
  queue = tracks.slice();
  qIndex = index;
  shuffleRoot = shuffle;
  for (const fn of queueListeners) fn();
}

function playIndex(i: number): void {
  const t = queue[i];
  if (!t) return;
  qIndex = i;
  const meta = trackMeta(t);
  const cover = coverUrl(t);

  audio.src = trackUrl(t);
  audio.play().catch((e: unknown) => {
    // AbortError: replaced by another track; NotAllowedError: autoplay blocked.
    if (e instanceof DOMException && (e.name === 'AbortError' || e.name === 'NotAllowedError')) return;
    console.warn(e);
  });

  els.player.hidden = false;
  els.npTitle.textContent = meta.title;
  els.npSub.textContent = [meta.artist, meta.album].filter(Boolean).join(' — ');
  if (cover) els.npCover.src = cover;
  else els.npCover.removeAttribute('src');
  els.seek.value = '0';
  els.seek.max = '0';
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
  for (const fn of listeners) fn(t);
}

function next(): void {
  if (qIndex < queue.length - 1) playIndex(qIndex + 1);
}

function prev(): void {
  if (audio.currentTime > 3 || qIndex === 0) audio.currentTime = 0;
  else playIndex(qIndex - 1);
}

function togglePlay(): void {
  if (!audio.src) return;
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
}

export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00';
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function updatePlayIcon(): void {
  const playing = !audio.paused;
  els.iconPlay.toggleAttribute('hidden', playing);
  els.iconPause.toggleAttribute('hidden', !playing);
  els.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
}

let seeking = false;
let lastPositionUpdate = 0;

function updatePosition(): void {
  const d = audio.duration;
  if (Number.isFinite(d)) {
    els.seek.max = String(d);
    els.tDur.textContent = fmtTime(d);
  }
  if (!seeking) {
    els.seek.value = String(audio.currentTime);
    els.tCur.textContent = fmtTime(audio.currentTime);
  }
  const now = Date.now();
  if ('mediaSession' in navigator && Number.isFinite(d) && now - lastPositionUpdate > 1000) {
    lastPositionUpdate = now;
    try {
      navigator.mediaSession.setPositionState({
        duration: d,
        position: Math.min(audio.currentTime, d),
        playbackRate: audio.playbackRate,
      });
    } catch { /* ignore */ }
  }
}

export function initPlayer(): void {
  audio.addEventListener('play', updatePlayIcon);
  audio.addEventListener('pause', updatePlayIcon);
  audio.addEventListener('timeupdate', updatePosition);
  audio.addEventListener('durationchange', updatePosition);
  audio.addEventListener('loadedmetadata', updatePosition);
  audio.addEventListener('ended', next);
  audio.addEventListener('error', () => {
    const t = currentTrack();
    if (!t) return;
    toast(`Can't play "${t.name}" (unsupported format or network error)`);
    setTimeout(next, 1500);
  });

  els.playBtn.addEventListener('click', togglePlay);
  els.nextBtn.addEventListener('click', next);
  els.prevBtn.addEventListener('click', prev);

  els.seek.addEventListener('input', () => {
    seeking = true;
    els.tCur.textContent = fmtTime(Number(els.seek.value));
  });
  els.seek.addEventListener('change', () => {
    audio.currentTime = Number(els.seek.value);
    seeking = false;
  });

  if ('mediaSession' in navigator) {
    const set = (action: MediaSessionAction, fn: MediaSessionActionHandler) => {
      try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* unsupported */ }
    };
    set('play', () => { audio.play().catch(() => {}); });
    set('pause', () => audio.pause());
    set('previoustrack', prev);
    set('nexttrack', next);
    set('seekto', (d) => { if (d.seekTime !== undefined) audio.currentTime = d.seekTime; });
    set('seekbackward', (d) => {
      audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset ?? 10));
    });
    set('seekforward', (d) => {
      audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset ?? 10));
    });
  }
}
