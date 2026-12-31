function el<T extends Element = HTMLElement>(id: string): T {
  const e: Element | null = document.getElementById(id);
  if (!e) throw new Error(`Missing element #${id}`);
  return e as T;
}

export const els = {
  audio: el<HTMLAudioElement>('audio'),
  main: el('main'),
  crumbs: el('crumbs'),
  list: el<HTMLUListElement>('list'),
  status: el('status'),
  folderHead: el('folder-head'),
  folderCover: el<HTMLImageElement>('folder-cover'),
  folderTitle: el('folder-title'),
  folderMeta: el('folder-meta'),
  playAll: el<HTMLButtonElement>('play-all'),
  shuffle: el<HTMLButtonElement>('shuffle'),
  player: el('player'),
  shuffleInfo: el('shuffle-info'),
  npCover: el<HTMLImageElement>('np-cover'),
  npTitle: el('np-title'),
  npSub: el('np-sub'),
  playBtn: el<HTMLButtonElement>('play-btn'),
  // SVG elements: no .hidden property, toggle the attribute instead
  iconPlay: el<SVGSVGElement>('icon-play'),
  iconPause: el<SVGSVGElement>('icon-pause'),
  prevBtn: el<HTMLButtonElement>('prev-btn'),
  nextBtn: el<HTMLButtonElement>('next-btn'),
  seek: el<HTMLInputElement>('seek'),
  tCur: el('t-cur'),
  tDur: el('t-dur'),
  settings: el<HTMLDialogElement>('settings'),
  settingsForm: el<HTMLFormElement>('settings-form'),
  setBase: el<HTMLInputElement>('set-base'),
  setKey: el<HTMLInputElement>('set-key'),
  settingsError: el('settings-error'),
  settingsCancel: el<HTMLButtonElement>('settings-cancel'),
  settingsBtn: el<HTMLButtonElement>('settings-btn'),
  search: el<HTMLInputElement>('search'),
  searchClear: el<HTMLButtonElement>('search-clear'),
  toast: el('toast'),
};

let toastTimer: number | undefined;

export function toast(msg: string): void {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { els.toast.hidden = true; }, 3500);
}

export function setStatus(msg: string, isError = false): void {
  els.status.textContent = msg;
  els.status.hidden = !msg;
  els.status.classList.toggle('error', isError);
}
