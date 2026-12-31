# bifplayer

Personal web music player (PWA, TypeScript + Vite). The app is static (GitHub
Pages); the music is served by nginx on my VPS, protected by a secret key. See
[PLAN.md](PLAN.md).

## Local development

Everything runs in Docker; no Node needed on the host.

```sh
cp dev/.env.example dev/.env     # set MUSIC_DIR to a local music folder
docker compose -f dev/docker-compose.yml up -d
```

| URL | What |
| --- | --- |
| http://localhost:8000 | app, Vite dev server (reloads on save) |
| http://localhost:8080/music/ | music, key `devkey` (same nginx snippet as production) |
| http://localhost:8001 | production build preview, service worker active |

In the app's settings the server URL defaults to `http://localhost:8080/music/`
when running on localhost, and to `https://janus1.iccan.us/music/` otherwise.

Common commands:

```sh
docker compose -f dev/docker-compose.yml exec app npm run typecheck
docker compose -f dev/docker-compose.yml exec app npm run build   # then open :8001
docker compose -f dev/docker-compose.yml logs -f app
docker compose -f dev/docker-compose.yml down
```

### Mobile layout tests

Playwright in Docker, emulating an iPhone 15 and iPhone SE (WebKit) and a
Pixel 7 (Chromium), plus Firefox at phone size, against the running dev server
and a fixed test library (`e2e/fixtures/music`, independent of `MUSIC_DIR`;
regenerate it with `bash tools/make_fixtures.sh`, needs ffmpeg):

```sh
docker compose -f dev/docker-compose.yml run --rm e2e
```

Screenshots of checked states end up in `test-results/shots/`. Tests are in
`e2e/`.

## Deploy

Push to `main`: GitHub Actions type-checks, builds and deploys `dist/` to
https://iccanobif.github.io/bifplayer/ (repo settings → Pages → Source:
"GitHub Actions").

## Production setup (VPS)

1. Copy `deploy/music-map.conf.example` into nginx's `http {}` context (e.g.
   `/etc/nginx/conf.d/bifplayer-map.conf`) and set a real key.
2. Copy `deploy/music-location.conf` (e.g. to
   `/etc/nginx/snippets/bifplayer-music-location.conf`), fix the `alias` path,
   and `include` it inside the HTTPS server block of the music host.
3. Make the music readable by the nginx worker user.
4. `nginx -t && systemctl reload nginx`
5. Check: `curl -i https://janus1.iccan.us/music/` → 403;
   `curl -i "https://janus1.iccan.us/music/?k=KEY"` → JSON listing.

## Layout

```
index.html            Vite entry
src/                  TypeScript sources + style.css
public/               copied as-is: manifest, service worker, icons
deploy/               nginx snippets for the VPS
dev/                  docker compose + nginx config for local development
tools/make_icons.py   regenerates public/icons/*.png
```
