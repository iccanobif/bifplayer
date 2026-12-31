import { HttpError, fetchListing } from './api';
import { DEFAULT_BASE } from './config';
import { els } from './dom';
import { getSettings, normalizeBase, saveSettings } from './settings';

let onSaved: () => void = () => {};

export function openSettings(): void {
  const s = getSettings();
  els.setBase.value = s ? s.base : DEFAULT_BASE;
  els.setKey.value = s ? s.key : '';
  els.settingsError.hidden = true;
  els.settingsCancel.hidden = !s;
  if (!els.settings.open) els.settings.showModal();
}

export function initSettingsDialog(saved: () => void): void {
  onSaved = saved;
  els.settingsBtn.addEventListener('click', openSettings);
  els.settingsCancel.addEventListener('click', () => els.settings.close());
  // Can't dismiss with Escape until configured.
  els.settings.addEventListener('cancel', (e) => { if (!getSettings()) e.preventDefault(); });

  els.settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const candidate = { base: normalizeBase(els.setBase.value), key: els.setKey.value.trim() };
    els.settingsError.hidden = true;
    try {
      await fetchListing([], candidate);
    } catch (err) {
      els.settingsError.textContent =
        err instanceof HttpError ? (err.status === 403 ? 'Wrong key.' : `Server answered ${err.status}.`)
        : err instanceof Error ? err.message : String(err);
      els.settingsError.hidden = false;
      return;
    }
    saveSettings(candidate);
    els.settings.close();
    onSaved();
  });
}
