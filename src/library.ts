// Walking the library through the JSON listings (no server-side index).

import { classify, fetchListing } from './api';
import { CRAWL_CONCURRENCY } from './config';
import type { Track } from './types';

export interface CrawlResult {
  /** Every folder below the root (not the root itself) */
  dirs: string[][];
  tracks: Track[];
  /** Folders whose listing failed */
  failed: number;
}

/** Recursively list a folder and everything below it, a few requests at a time. */
export async function crawl(
  root: string[],
  onProgress: (folders: number, tracks: number) => void = () => {},
): Promise<CrawlResult> {
  const dirs: string[][] = [];
  const tracks: Track[] = [];
  const pending: string[][] = [root];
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

  return { dirs, tracks, failed };
}

/** True if `path` is `root` or inside it. */
export function isUnder(path: string[], root: string[]): boolean {
  return root.length <= path.length && root.every((p, i) => path[i] === p);
}
