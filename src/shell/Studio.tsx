import { useSyncExternalStore } from 'react';
import { has } from '../shared/runtime';
import type { CoverQuery } from '../../contract/v1/operations';
import { portraitImage } from '../shared/portraits';
import { cancelRead } from '../shared/read-progress';
import { loadPicture, pictureKey, pictureLifetime, type PictureStatus } from '../skins/pictures';
import { artworkColor } from './palette';
import { commitPreferences, settings as local, persist } from '../settings/preferences';

type Appearance = Pick<typeof local, 'theme' | 'color_mode' | 'adaptive_color'>;
function themeMode(settings: Appearance) {
  return settings.theme === 'hextech' ? 'hextech' : settings.color_mode;
}

// 迁移中或配置读取失败时也沿用首页带来的主题。
let mode = document.documentElement.dataset.startup ?? themeMode(local);
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
function applyTheme() {
  const theme = mode === 'auto' ? (systemDark.matches ? 'dark' : 'light') : mode;
  if (document.body.dataset.theme === theme) return;
  document.body.dataset.theme = theme;
  favicon.href = './orbit-' + theme + '-small.svg';
}
applyTheme();
systemDark.addEventListener('change', () => {
  if (mode === 'auto') applyTheme();
});

export function appearance(settings: Appearance) {
  mode = themeMode(settings);
  applyTheme();
  const adaptive = mode !== 'hextech' && settings.adaptive_color;
  if (adaptive !== useArtworkColor) {
    useArtworkColor = adaptive;
    updateAccent();
  }
}

const layout = document.body;
export async function restoreLayout() {
  await commitPreferences({ left: null, right: null });
  layout.style.removeProperty('--left');
  layout.style.removeProperty('--right');
}

for (const side of ['left', 'right'] as const) {
  const min = side === 'left' ? 204 : 278,
    max = side === 'left' ? 315 : 395;
  const apply = (w: number) => layout.style.setProperty('--' + side, Math.max(min, Math.min(max, w)) + 'px');
  window.addEventListener('profile-loaded', () => {
    const stored = Number(local[side]);
    if (stored) apply(stored);
    else layout.style.removeProperty('--' + side);
  });
  document.addEventListener('pointerdown', (e) => {
    const handle = e.target;
    if (!(handle instanceof HTMLElement) || !handle.matches('.resize-' + side)) return;
    if (e.button !== 0) return;
    handle.setPointerCapture(e.pointerId);
    layout.classList.add('resizing');
    const grid = handle.parentElement!;
    const width = handle.getBoundingClientRect().x - grid.getBoundingClientRect().x + handle.offsetWidth / 2;
    const start = side === 'left' ? width : grid.clientWidth - width;
    handle.onpointermove = (move) => apply(start + (move.clientX - e.clientX) * (side === 'left' ? 1 : -1));
    handle.onlostpointercapture = () => {
      handle.onpointermove = null;
      layout.classList.remove('resizing');
      const value = layout.style.getPropertyValue('--' + side);
      if (value) persist({ [side]: parseFloat(value) });
    };
  });
  document.addEventListener('dblclick', (e) => {
    if (!(e.target instanceof HTMLElement) || !e.target.matches('.resize-' + side)) return;
    layout.style.removeProperty('--' + side);
    persist({ [side]: null });
  });
}

const cover = document.getElementById('cover-art')!;
type CoverScope = CoverQuery & ({ champion: string } | { map: number });
type Artwork = {
  key: string;
  scope: CoverScope;
  owner: AbortSignal;
  controller: AbortController;
  signal: AbortSignal;
  portrait?: string;
  image: Promise<HTMLImageElement | null>;
  color?: Promise<ReturnType<typeof artworkColor>>;
};
let currentArt: Artwork | null = null;
let useArtworkColor = false;
let status: PictureStatus = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function report(value: PictureStatus) {
  status = value;
  for (const listener of listeners) listener();
}
export function useCoverStatus() {
  return useSyncExternalStore(subscribe, () => status);
}

async function sampleArtwork(art: Artwork) {
  // 原皮头像更突出英雄本身。没有可用头像时才回到原画，其他款式只取自己的原画。
  if (art.portrait) {
    try {
      const icon = await portraitImage(art.portrait, art.signal);
      if (icon && art === currentArt && !art.signal.aborted) {
        const color = artworkColor(icon);
        if (color) return color;
      }
    } catch {
      /* 头像解码失败时仍可用原画。 */
    }
  }
  const image = await art.image;
  return image && art === currentArt && !art.signal.aborted ? artworkColor(image) : null;
}

async function updateAccent() {
  const art = currentArt;
  let color = null;
  if (art && useArtworkColor) {
    // 同一张图的深浅色共用一次取样，切换预览不重复请求或解码。
    color = await (art.color ??= sampleArtwork(art));
    if (art !== currentArt || art.signal.aborted || !useArtworkColor) return;
  }
  document.body.style.setProperty('--art-color', color);
  document.body.classList.toggle('has-art-color', !!color);
}

async function loadCover(scope: CoverScope, signal: AbortSignal) {
  try {
    const picture = await loadPicture(scope, signal, (read) => report({ state: 'loading', signal: read }));
    if (signal.aborted) return null;
    if (!picture) {
      report({ state: 'missing' });
      return null;
    }
    const { image } = picture;
    if ('map' in scope) image.className = 'map-cover';
    if (scope.skin_art && image.naturalWidth < image.naturalHeight) image.className = 'cover-cutout';
    report(null);
    return image;
  } catch (error) {
    if (!signal.aborted) report({ state: 'failed', error });
    return null;
  }
}

export function retryCover() {
  if (currentArt && !currentArt.signal.aborted && status?.state === 'failed')
    void showCover(currentArt.scope, currentArt.owner, true);
}

export async function showCover(scope: CoverScope | null, owner?: AbortSignal, retry = false) {
  if (owner?.aborted) return;
  if (!has('cover') || !scope || !owner) {
    if (currentArt) cancelRead(currentArt.controller, 'selection');
    currentArt = null;
    report(null);
    void updateAccent();
    cover.hidden = true;
    return cover.replaceChildren();
  }
  const key = pictureKey(scope);
  if (!retry && currentArt?.key === key && currentArt.owner === owner && !currentArt.signal.aborted) return;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, owner, pictureLifetime()]);
  cover.hidden = false;
  report({ state: 'loading' });
  const art: Artwork = {
    key,
    scope,
    controller,
    owner,
    signal,
    portrait: 'champion' in scope && scope.skin_ids?.[0] === 0 ? scope.champion : undefined,
    image: loadCover(scope, signal),
  };
  if (currentArt) cancelRead(currentArt.controller, 'selection');
  currentArt = art;
  void updateAccent();
  const image = await art.image;
  if (art !== currentArt || signal.aborted) return;
  cover.hidden = !image;
  if (!image) return cover.replaceChildren();
  // 新图解码完成后覆盖旧图，交叠期间只保留最近两张。
  const previous = cover.lastElementChild;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) cover.replaceChildren(image);
  else {
    if (cover.firstElementChild !== previous) cover.firstElementChild?.remove();
    cover.append(image);
    const fade = image.animate(
      [
        { opacity: 0, transform: 'scale(1.04)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 300, easing: 'ease-out' },
    );
    fade.onfinish = () => previous?.remove();
  }
}
