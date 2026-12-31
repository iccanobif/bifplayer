// Played through an <audio> element, which outputs sound only: a video track
// in a .webm / .mp4 is simply ignored.
export const AUDIO_EXT = ['mp3', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'wav', 'webm', 'mp4'];
export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp'];
export const COVER_NAMES = ['cover', 'folder', 'front', 'album'];

export const SETTINGS_KEY = 'bifplayer.settings';
export const INDEX_KEY = 'bifplayer.index';

export const IS_DEV = ['localhost', '127.0.0.1'].includes(location.hostname);
export const DEFAULT_BASE = IS_DEV ? 'http://localhost:8080/music/' : 'https://janus1.iccan.us/music/';

export const CRAWL_CONCURRENCY = 6;
export const MAX_RESULTS = 300;
