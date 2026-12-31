import './style.css';
import { initBrowse, loadFolder, pathFromHash, renderEmpty } from './browse';
import { initPlayer } from './player';
import { initSearch, loadIndex, resetSearchBox } from './search';
import { initShuffle } from './shuffle';
import { getSettings } from './settings';
import { initSettingsDialog, openSettings } from './settingsDialog';

initPlayer();
initBrowse();
initSearch();
initShuffle();
initSettingsDialog(() => {
  loadIndex();
  resetSearchBox();
  void loadFolder(pathFromHash());
});

// Folder navigation (including tapping a folder in search results).
window.addEventListener('hashchange', () => {
  if (!getSettings()) return;
  resetSearchBox();
  void loadFolder(pathFromHash());
});

if (getSettings()) {
  loadIndex();
  void loadFolder(pathFromHash());
} else {
  renderEmpty();
  openSettings();
}

// Only in production builds: in dev, Vite serves unbundled modules that the
// service worker would needlessly cache.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e: unknown) => console.warn('SW registration failed', e));
}
