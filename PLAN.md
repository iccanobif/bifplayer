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
GitHub repo ──(git push)──► GitHub Pages: index.html (player)
                                 │  fetch  https://music.example.com/<dir>/?k=KEY   (JSON listing)
                                 │  <audio src="https://music.example.com/<file>?k=KEY">
                                 ▼
               VPS: existing nginx (HTTPS via current certbot setup)
                    root /srv/music   → folders = artists/albums, files = tracks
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

## nginx configuration (draft)

```nginx
# http {} context, e.g. conf.d/music-map.conf
map $arg_k $music_key_ok {
    default                    0;
    "LONG-RANDOM-SECRET-HERE"  1;   # add a 2nd line to rotate keys without downtime
}

server {
    listen 443 ssl http2;
    server_name music.example.com;
    # ssl_certificate ... (existing certbot setup)

    root /srv/music;

    location / {
        add_header Access-Control-Allow-Origin   "https://<github-user>.github.io" always;
        add_header Access-Control-Expose-Headers "Content-Range, Accept-Ranges, Content-Length" always;
        add_header Vary Origin always;

        if ($request_method = OPTIONS) { return 204; }
        if ($music_key_ok = 0)         { return 403; }

        autoindex on;
        autoindex_format json;
    }
}
```

`GET /Artist/Album/?k=KEY` returns e.g.:

```json
[
  { "name": "01 - Song.mp3", "type": "file", "mtime": "...", "size": 3456789 },
  { "name": "cover.jpg",     "type": "file", "mtime": "...", "size": 12345 },
  { "name": "Bonus",         "type": "directory", "mtime": "..." }
]
```

## Front end (MVP)

Single `index.html` with vanilla JS/CSS, no build step.

- **Settings**: server URL + key, saved in `localStorage`.
- **Folder browser**: directories first, then audio files
  (`.mp3 .ogg .opus .m4a .flac`), sorted by name (so `01 - …` prefixes give
  track order). Breadcrumb navigation.
- **Playback**: tapping a track plays it and queues the rest of the folder;
  "play folder" button.
- **Player bar**: play/pause, prev/next, seek bar.
- **Media Session API**: lock-screen / headphone controls. Metadata derived from
  the path: title = filename without extension and track number, album = parent
  folder, artist = grandparent folder.
- **Cover art**: `cover.jpg` / `folder.jpg` in the folder, if present.

No metadata indexer: filenames and folder structure are trusted as-is.

## Deployment

- **Front end**: GitHub Pages serving the repo root. Deploy = push to `main`.
- **VPS**: add the nginx config above, `nginx -t && systemctl reload nginx`.
- Local testing: open `index.html` and point it at the VPS (temporarily allow
  that origin in CORS).

## Milestones

1. nginx config on the VPS; verify with `curl` (403 without key, 206 with a
   `Range` header, JSON listing for directories).
2. `index.html` MVP + README with setup instructions.
3. GitHub repo + Pages enabled; test on the phone.

## Later / ideas

- PWA (manifest + service worker) for home-screen install.
- Indexer (e.g. Python + mutagen, cron) → `library.json` with tags, enabling
  search, artist/album views, real cover art.
- Playlists (stored locally, export/import), resume last position.
- Offline downloads (Cache API).
- Signed, expiring URLs (`secure_link`).
- Move to Vite + TypeScript if the app outgrows a single file.

## Open questions

- Phone platform (iPhone vs Android)? Ogg Vorbis/Opus support on iOS Safari
  depends on version; may need to pre-convert those files.
- Domain/subdomain for the music server.
- GitHub username (for the CORS origin).
