# bifplayer

Personal web music player (PWA). The app is static (GitHub Pages); the music is
served by nginx on my VPS, protected by a secret key. See [PLAN.md](PLAN.md).

## Local testing

Requires Docker.

```sh
cp dev/.env.example dev/.env     # set MUSIC_DIR to a local music folder
docker compose -f dev/docker-compose.yml up -d
```

Open http://localhost:8000. In the settings dialog the server URL defaults to
`http://localhost:8080/music/`; the key is `devkey`.

Stop with `docker compose -f dev/docker-compose.yml down`.

## Production setup (VPS)

1. Copy `deploy/music-map.conf.example` into nginx's `http {}` context (e.g.
   `/etc/nginx/conf.d/bifplayer-map.conf`), set a real key and the GitHub Pages
   origin.
2. Copy `deploy/music-location.conf` (e.g. to
   `/etc/nginx/snippets/bifplayer-music-location.conf`), fix the `alias` path,
   and `include` it inside the `music.example.com` server block.
3. `nginx -t && systemctl reload nginx`
4. Check: `curl -i https://music.example.com/music/` → 403;
   `curl -i "https://music.example.com/music/?k=KEY"` → JSON listing.

## Front end deploy

GitHub Pages serving the `main` branch root. Push = deploy.

## Icons

`python tools/make_icons.py` regenerates the PNGs in `icons/`.
