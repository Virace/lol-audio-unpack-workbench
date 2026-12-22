import { operations } from './operations';
import { ServiceDisconnected } from './http';
let generation = 0;
export const portraitGeneration = () => generation;
import { has, lifetime } from './runtime';
import type { Source } from './game-source';
let currentScope: Source['scope'] | undefined;
lifetime.addEventListener('abort', () => clearPortraits(), { once: true });
const images = new Map<string, Promise<string | null>>();

export function clearLibraryPortraits() {
  generation++;
  for (const [key, pending] of images) {
    if (!key.startsWith('library:')) continue;
    pending.then((url) => {
      if (url) URL.revokeObjectURL(url);
    });
    images.delete(key);
  }
}

function clearPortraits() {
  images.forEach((p) =>
    p.then((url) => {
      if (url) URL.revokeObjectURL(url);
    }),
  );
  images.clear();
  generation++;
}
export function setPortraitSource(source: Source) {
  clearPortraits();
  currentScope = source.scope;
}

// 名单、中栏和原皮配色共用同一份请求，切换客户端时统一释放。
export function portraitUrl(key: string) {
  if (!has('portraits') || (key.startsWith('item:') && !has('items'))) return Promise.resolve(null);
  if (!images.has(key)) {
    const offline = key.startsWith('library:');
    const scope = offline ? { offline: true } : currentScope;
    const name = offline ? key.slice('library:'.length) : key;
    const [kind, id, state = 'default'] = name.split(':');
    let request: Promise<Blob>;
    if (kind === 'map')
      request = operations.portrait({
        ...scope,
        map: Number(id),
        state: state === 'active' ? 'active' : 'default',
      });
    else if (!offline && kind === 'item') request = operations.itemIcon({ ...scope, id: Number(id) });
    else request = operations.portrait({ ...scope, champion: name });
    const pending = request
      .then((blob) => (blob.size ? URL.createObjectURL(blob) : null))
      .catch((error) => {
        // 断连不代表头像缺失。旧来源的迟到响应也不能移除换源后的请求。
        if (error instanceof ServiceDisconnected && images.get(key) === pending) images.delete(key);
        return null;
      });
    images.set(key, pending);
  }
  return images.get(key)!;
}
