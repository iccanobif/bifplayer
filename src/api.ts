// Talking to the music server: URLs, listings, and file name helpers.

import { AUDIO_EXT, COVER_NAMES, IMAGE_EXT } from './config';
import { requireSettings } from './settings';
import type { Entry, Listing, Settings, Track } from './types';

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

/** URL of a folder (no file) or of a file inside it, with the key attached. */
export function urlFor(path: string[], file?: string, s: Settings = requireSettings()): string {
  let u = s.base + path.map((p) => encodeURIComponent(p) + '/').join('');
  if (file) u += encodeURIComponent(file);
  return u + '?k=' + encodeURIComponent(s.key);
}

export async function fetchListing(path: string[], s?: Settings): Promise<Entry[]> {
  let res: Response;
  try {
    res = await fetch(urlFor(path, undefined, s), { cache: 'no-cache' });
  } catch {
    throw new Error(navigator.onLine === false
      ? 'You are offline.'
      : 'Cannot reach the music server (network or CORS problem).');
  }
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as Entry[];
}

export function splitExt(name: string): [base: string, ext: string] {
  const i = name.lastIndexOf('.');
  return i > 0 ? [name.slice(0, i), name.slice(i + 1).toLowerCase()] : [name, ''];
}

/** "01 - Intro.mp3" -> { num: "1", title: "Intro" } */
export function parseTrackName(name: string): { num: string; title: string } {
  const [base] = splitExt(name);
  // require a separator so "26 Is Dancier Than 4" is not split into track 26
  const m = base.match(/^(\d{1,3})\s*[-._)]\s*(.+)$/);
  return m?.[1] && m[2] ? { num: String(Number(m[1])), title: m[2] } : { num: '', title: base };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function pickCover(images: string[]): string | null {
  const named = images.find((n) => COVER_NAMES.includes(splitExt(n)[0].toLowerCase()));
  return named ?? images[0] ?? null;
}

export function classify(entries: Entry[]): Listing {
  const dirs: string[] = [];
  const tracks: string[] = [];
  const images: string[] = [];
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

export const trackKey = (t: Track): string => [...t.path, t.name].join('/');
export const trackUrl = (t: Track): string => urlFor(t.path, t.name);
export const coverUrl = (t: Track): string | null => (t.cover ? urlFor(t.path, t.cover) : null);

export function trackMeta(t: Track): { title: string; album: string; artist: string } {
  return {
    title: parseTrackName(t.name).title,
    album: t.path.at(-1) ?? '',
    artist: t.path.at(-2) ?? '',
  };
}
