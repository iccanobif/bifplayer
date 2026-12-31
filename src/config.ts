export const AUDIO_EXT = ['mp3', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'wav'];
export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp'];
export const COVER_NAMES = ['cover', 'folder', 'front', 'album'];

export const SETTINGS_KEY = 'bifplayer.settings';
export const INDEX_KEY = 'bifplayer.index';

export const IS_DEV = ['localhost', '127.0.0.1'].includes(location.hostname);
// Production default comes from the optional DEFAULT_SERVER repository
// variable at build time (see .github/workflows/deploy.yml), so the server
// address is not in the source. Empty = type it in the settings dialog.
export const DEFAULT_BASE = IS_DEV
  ? 'http://localhost:8080/music/'
  : (import.meta.env.VITE_DEFAULT_SERVER ?? '');

export const CRAWL_CONCURRENCY = 6;
export const MAX_RESULTS = 300;
