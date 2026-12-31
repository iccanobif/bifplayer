# bifplayer — plan

A personal web music player. The music lives on my VPS; the player is a static
web app (hosted on GitHub Pages) that I open on my phone. Only I can access the
music.

## Goals

- Play my own music files (mp3, ogg, …) from a phone browser.
- Static front end: no backend code, deploy = `git push` to GitHub Pages.
- Music served by the existing nginx on the VPS, accessible only to me.
- Start **very minimal**; refine later.

## Architecture

```
GitHub repo ──(git push)──► GitHub Pages: https://<github-user>.github.io/bifplayer/
                                 │  fetch  https://music.example.com/music/<dir>/?k=KEY   (JSON listing)
                                 │  <audio src="https://music.example.com/music/<file>?k=KEY">
                                 ▼
               VPS: existing nginx, server music.example.com (existing HTTPS setup)
                    location /music/ → /srv/music   (folders = artists/albums, files = tracks)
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
  plus `http://localhost:8000` for development). The real file holds the key
  and is never committed.
- `deploy/music-location.conf` (included in the music.example.com server block):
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

`GET https://music.example.com/music/Artist/Album/?k=KEY` returns e.g.:

```json
[
  { "name": "01 - Song.mp3", "type": "file", "mtime": "...", "size": 3456789 },
  { "name": "cover.jpg",     "type": "file", "mtime": "...", "size": 12345 },
  { "name": "Bonus",         "type": "directory", "mtime": "..." }
]
```

## Front end (MVP)

Vanilla HTML/JS/CSS, no build step, installable as a **PWA from day one**.

Files (repo root = Pages root):

```
index.html            markup + links to the rest
app.js                player logic
style.css
manifest.webmanifest  name, icons, display: standalone, scope/start_url ./
sw.js                 service worker: caches the app shell only
icons/                192px, 512px, maskable, apple-touch-icon (180px), svg
tools/make_icons.py   regenerates the PNG icons (stdlib only)
deploy/               nginx snippets for the VPS (location + map example)
dev/                  docker compose + nginx config for local testing
```

- **Settings**: server URL (default `https://music.example.com/music/`) + key, saved
  in `localStorage`.
- **Folder browser**: directories first, then audio files
  (`.mp3 .ogg .oga .opus .m4a .aac .flac .wav`, case-insensitive), sorted
  naturally by name (so `01 - …` prefixes give
  track order). Other files are hidden (count shown). Breadcrumb navigation;
  the current folder lives in the URL hash, so the back button works.
- **Playback**: tapping a track plays it and queues the rest of the folder;
  "play folder" button.
- **Player bar**: play/pause, prev/next, seek bar.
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
- **Unplayable files** (format not supported by the browser): toast, then skip
  to the next track.

No metadata indexer: filenames and folder structure are trusted as-is.

### PWA details

- **Manifest**: `start_url` and `scope` relative (`./`) so it works under
  `/bifplayer/`; `display: standalone`; dark theme colour.
- **iOS extras** in `index.html`: `apple-touch-icon`,
  `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`
  (iOS ignores some manifest fields).
- **Service worker**: precaches the app shell (`index.html`, `app.js`,
  `style.css`, icons) and serves it **network-first**: always fresh when
  online, cached copy when offline. No manual cache-busting needed; the cache
  name only changes if the shell file list changes.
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

- **Front end**: GitHub repo `bifplayer`, Pages serving the repo root at
  `https://<github-user>.github.io/bifplayer/`. Deploy = push to `main`.
  The CORS origin is just `https://<github-user>.github.io` (origins have no path).
- **VPS**: add the `map` and the `location /music/` block to the existing
  music.example.com config, then `nginx -t && systemctl reload nginx`.
- **Local testing**: `docker compose -f dev/docker-compose.yml up -d` runs
  nginx with the *same* `deploy/music-location.conf` snippet: app on
  `http://localhost:8000`, music on `http://localhost:8080/music/` (key
  `devkey`), music folder from `MUSIC_DIR` in `dev/.env`. `localhost` is a
  secure context, so the service worker works.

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
- Playlists (stored locally, export/import), resume last position.
- Offline downloads (Cache API).
- Signed, expiring URLs (`secure_link`).
- Move to Vite + TypeScript if the app outgrows a handful of files.

## Open questions

- Phone platform (iPhone vs Android)? Ogg Vorbis/Opus support on iOS Safari
  depends on version; may need to pre-convert those files.
- GitHub username (for the Pages URL and the CORS origin).
