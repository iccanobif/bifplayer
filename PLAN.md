# bifplayer — plan

A personal web music player. The music lives on my VPS; the player is a static
web app (hosted on GitHub Pages) that I open on my phone. Only I can access the
music.

## Goals

- Play my own music files (mp3, ogg, …) from a phone browser.
- Static front end: no backend code; `git push` → GitHub Actions builds and
  deploys to GitHub Pages.
- Music served by the existing nginx on the VPS, accessible only to me.
- Start **very minimal**; refine later.

## Architecture

```
GitHub repo ──(push, Actions build)──► GitHub Pages: https://iccanobif.github.io/bifplayer/
                                 │  fetch  https://janus1.iccan.us/music/<dir>/?k=KEY   (JSON listing)
                                 │  <audio src="https://janus1.iccan.us/music/<file>?k=KEY">
                                 ▼
               VPS: existing nginx, server janus1.iccan.us (existing HTTPS setup)
                    location /music/ → music folder   (folders = artists/albums, files = tracks)
```

No extra containers: nginx serves the files and directory listings directly.

## Access control

Basic Auth is **not** used, because it doesn't work well with a cross-origin
static app:

- `<audio>` can't send an `Authorization` header.
- Browsers block auth prompts / `user:pass@` URLs for cross-origin subresources.
- Fetching whole files as blobs with a header kills streaming and seeking.

Instead: **secret key in the query string** (`?k=<long-random-secret>`).

- nginx returns 403 for any request without a valid key (files *and* listings).
- The key is typed once into the app's settings screen and stored in
  `localStorage` on the phone. The repo / Pages site contain no secrets.
- `<audio>` streams and seeks natively (HTTP range requests).
- Trade-off: a leaked URL grants access until the key is rotated. Acceptable
  for a personal library.
- Possible hardening later: expiring signed URLs with nginx `secure_link`;
  strip `$args` from access logs; fail2ban on repeated 403s.

Fallback if this turns out badly: host the app on the VPS too (same origin)
behind real Basic Auth.

## nginx configuration

Lives in `deploy/` (the source of truth; also used by the local dev setup):

- `deploy/music-map.conf.example` (http context): `map $arg_k
  $bifplayer_key_ok` (valid keys; two lines = rotation without downtime) and
  `map $http_origin $bifplayer_cors_origin` (allowed origins: the Pages origin,
  plus `http://localhost:8000` / `:8001` for development). The real file holds the key
  and is never committed.
- `deploy/music-location.conf` (included in the janus1.iccan.us server block):
  `location /music/` with `alias` to the music folder, CORS headers, 403
  without a valid key, `autoindex_format json`, correct audio MIME types.

Notes:

- `add_header` in a location **replaces** (doesn't extend) any `add_header`
  inherited from the server block (e.g. HSTS). If the server block sets headers,
  repeat the ones you need in the location.
- The 403 response carries the CORS headers, so the app can tell "wrong key"
  apart from "server unreachable".
- The app only does simple GETs (no custom headers), so no CORS preflight is
  expected; the OPTIONS line is just a safety net.

`GET https://janus1.iccan.us/music/Artist/Album/?k=KEY` returns e.g.:

```json
[
  { "name": "01 - Song.mp3", "type": "file", "mtime": "...", "size": 3456789 },
  { "name": "cover.jpg",     "type": "file", "mtime": "...", "size": 12345 },
  { "name": "Bonus",         "type": "directory", "mtime": "..." }
]
```

## Front end (MVP)

TypeScript (strict) + Vite, no framework, installable as a **PWA from day
one**.

```
index.html            Vite entry
src/
  main.ts             boot, hash routing, wiring
  config.ts           constants (extensions, default server URL, limits)
  types.ts            Settings, Entry (nginx listing), Listing, Track
  settings.ts         settings in localStorage
  settingsDialog.ts   settings dialog (validates by fetching the root listing)
  api.ts              URLs with key, listings, file name parsing
  dom.ts              typed element lookup, toast, status line
  browse.ts           folder view, breadcrumbs, list items
  player.ts           queue, <audio>, player bar, Media Session
  search.ts           library crawl/index + search
  style.css
public/               copied as-is into dist/
  manifest.webmanifest, sw.js, icons/
tools/make_icons.py   regenerates the PNG icons (stdlib only)
deploy/               nginx snippets for the VPS (location + map example)
dev/                  docker compose + nginx config for local development
.github/workflows/    build + deploy to Pages
```

- **Settings**: server URL (default `https://janus1.iccan.us/music/`, or
  `http://localhost:8080/music/` in dev) + key, saved in `localStorage`.
- **Folder browser**: directories first, then audio files
  (`.mp3 .ogg .oga .opus .m4a .aac .flac .wav .webm .mp4`, case-insensitive;
  for `.webm`/`.mp4` with a video track only the audio plays), sorted
  naturally by name (so `01 - …` prefixes give
  track order). Other files are hidden (count shown). Breadcrumb navigation;
  the current folder lives in the URL hash, so the back button works.
- **Playback**: tapping a track plays it and queues the rest of the folder;
  "play folder" button.
- **Player bar**: play/pause, prev/next, seek bar.
- **Layout**: app shell where the document never scrolls: `body` is `100dvh`
  tall, a column of header / scrolling `<main>` / player. Only the list
  scrolls, so the player can't be pushed off screen by mobile browser bars or
  the on-screen keyboard (a `position: fixed` player did that on a real phone).
- **Testing**: Playwright e2e tests in Docker (`e2e` compose service, profile
  `test`) on emulated iPhone 15 / iPhone SE (WebKit) and Pixel 7 (Chromium):
  the player stays fully on screen, no horizontal overflow, the document
  never scrolls, across folders, search, scrolling, viewport resizes and
  search focus; player controls, shuffle, and real decoding of webm/mp4 with
  video. The tests use a fixed test library (`e2e/fixtures/music`, tiny
  generated tones, regenerated with `tools/make_fixtures.sh`) served by a
  test-only nginx container with the production snippet, so they don't
  depend on what's in `MUSIC_DIR`. Screenshots in `test-results/shots/`.
  Emulation doesn't model real browser toolbars, so a final check on the
  phone is still needed.
- **Media Session API**: lock-screen / headphone controls. Metadata derived from
  the path: title = filename without extension and track number, album = parent
  folder, artist = grandparent folder.
- **Cover art**: `cover` / `folder` / `front` / `album` image in the folder
  (case-insensitive), else the first image found.
- **Search**: a search box over the whole library. With no server-side index,
  the first search crawls every folder through the JSON listings (6 requests
  in parallel) and stores the result (folder paths + tracks) in
  `localStorage`; later searches are instant and work on that copy. A
  "refresh" link rebuilds it after adding music. Matching: every word must
  appear in the track's path (folders + filename), case- and
  accent-insensitive. Tapping a track plays the result list as the queue;
  tapping a folder opens it.
- **Shuffle mode**: a "🔀 Shuffle" toggle in every folder header (filled =
  on). Turning it on queues every track in the visible folder *and all its
  subfolders* (the whole library at the top level) in random order
  (Fisher–Yates); the player bar then shows "Shuffling through Music /
  <path>". Toggling never interrupts the current song: turning it on keeps
  the song playing and the shuffled order follows when it ends (playback
  starts right away only if nothing was loaded); turning it off continues
  through the song's album in order (fetching that folder's listing if the
  song came from outside the shuffled folder). Playing anything else
  (a track, "Play all") also turns it off. One global mode: the button shows
  "on" in every folder; to shuffle another folder, toggle off and on there.
  Tracks come from the search index when it exists (instant), otherwise by
  crawling just that subtree (`src/library.ts`, shared with search).
- **Unplayable files** (format not supported by the browser): toast, then skip
  to the next track.

No metadata indexer: filenames and folder structure are trusted as-is.

### PWA details

- **Manifest**: `start_url` and `scope` relative (`./`) so it works under
  `/bifplayer/`; `display: standalone`; dark theme colour.
- **iOS extras** in `index.html`: `apple-touch-icon`,
  `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`
  (iOS ignores some manifest fields).
- **Service worker** (`public/sw.js`, handwritten): on install it precaches
  `index.html`, the manifest, icons, and the hashed JS/CSS bundles it finds
  referenced in `index.html`; then serves same-origin requests
  **network-first**: always fresh when online, cached copy when offline.
  Registered only in production builds (Vite's dev server serves unbundled
  modules that shouldn't be cached).
- **The SW does not touch music requests**: anything not same-origin (the VPS)
  goes straight to the network. Proxying audio through a SW breaks range
  requests / seeking on some browsers, and caching audio is out of scope for now.
- **Offline behaviour**: the app opens offline, but listings and playback need
  the network (show a clear error).
- **Updates**: with network-first, a reload picks up new files; no update
  banner needed for now.
- **Gotcha**: an installed PWA on iOS has its own storage, separate from
  Safari, so the key must be entered again inside the installed app.

## Deployment

- **Front end**: GitHub repo `bifplayer`; `.github/workflows/deploy.yml` runs
  `npm ci && npm run build` (type check + Vite build) on every push to `main`
  and deploys `dist/` to `https://iccanobif.github.io/bifplayer/` (Pages
  source: "GitHub Actions"). Vite uses `base: './'`, so the build works under
  the `/bifplayer/` path. The CORS origin is just `https://iccanobif.github.io`
  (origins have no path).
- **VPS**: nginx: the map file in `conf.d/`, the location snippet included in the
  janus1.iccan.us server block, read access for the worker user via ACLs,
  then `nginx -t && systemctl reload nginx`. The server-specific setup script
  (`deploy/*.local.sh`) and the real map file are git-ignored.
- **Local development**: all in Docker (`dev/docker-compose.yml`), no Node on
  the host:
  - `:8000` Vite dev server in a `node:22-alpine` container (live reload; file
    polling because change events don't cross Windows bind mounts;
    `node_modules` in a named volume),
  - `:8080` nginx serving the music with the *same* `deploy/music-location.conf`
    snippet (key `devkey`, folder from `MUSIC_DIR` in `dev/.env`),
  - `:8001` nginx serving `dist/` to test the production build / service worker.

## Milestones

1. nginx config on the VPS; verify with `curl` (403 without key, 206 with a
   `Range` header, JSON listing for directories).
2. MVP player as a PWA (manifest, service worker, icons) + README with setup
   instructions.
3. GitHub repo + Pages enabled; install on the phone's home screen and test
   (including lock-screen controls and playback with the screen off).

## Later / ideas

- Indexer (e.g. Python + mutagen, cron) → `library.json` with tags, enabling
  tag-based search (replacing the client-side crawl), artist/album views,
  real cover art.
- Offline downloads (Cache API).
- Keyboard shortcuts for desktop usage.
- Shuffle playback.

## Open questions

- Phone platform (iPhone vs Android)? Ogg Vorbis/Opus support on iOS Safari
  depends on version; may need to pre-convert those files.
