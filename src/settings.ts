import { SETTINGS_KEY } from './config';
import type { Settings } from './types';

function load(): Settings | null {
  try {
    const s: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (s && typeof s === 'object' && 'base' in s && 'key' in s &&
        typeof s.base === 'string' && typeof s.key === 'string' && s.base && s.key) {
      return { base: s.base, key: s.key };
    }
  } catch { /* ignore */ }
  return null;
}

let current = load();

export const getSettings = (): Settings | null => current;

export function requireSettings(): Settings {
  if (!current) throw new Error('Not configured');
  return current;
}

export function saveSettings(s: Settings): void {
  current = s;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export function normalizeBase(url: string): string {
  url = url.trim();
  return url.endsWith('/') ? url : url + '/';
}
