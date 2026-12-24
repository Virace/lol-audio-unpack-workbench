import { operations } from './operations';
import { ServiceDisconnected } from './http';
import { has, lifetime } from './runtime';
import type { Source } from './game-source';
import { portraitBatch, type PortraitBatch } from './portrait-batch';

let generation = 0;
let currentScope: Source['scope'] | undefined;
let remote = false;
let prepared: PortraitBatch | undefined;
let unavailable = false;
export const portraitGeneration = () => generation;
export const remotePortraits = () => remote;

type ImageRequest = {
  controller: AbortController;
  result: Promise<string | null>;
  users: number;
  done: boolean;
};
const images = new Map<string, ImageRequest>();
const queue = new Set<() => void>();
let active = 0;

// CDN 头像与音频共用分片。只对在线名单限流，已滚走的行可以在排队时取消。
async function read(key: string, signal: AbortSignal) {
  const limited = remote && !key.startsWith('library:');
  if (limited) {
    await new Promise<void>((resolve, reject) => {
      const start = () => {
        queue.delete(start);
        signal.removeEventListener('abort', cancel);
        active++;
        resolve();
      };
      const cancel = () => {
        queue.delete(start);
        reject(signal.reason);
      };
      if (active < 3) start();
      else {
        queue.add(start);
        signal.addEventListener('abort', cancel, { once: true });
      }
    });
  }
  try {
    signal.throwIfAborted();
    const offline = key.startsWith('library:');
    const scope = offline ? { offline: true } : currentScope;
    const name = offline ? key.slice('library:'.length) : key;
    const [kind, id, state = 'default'] = name.split(':');
    if (kind === 'map')
      return await operations.portrait(
        {
          ...scope,
          map: Number(id),
          state: state === 'active' ? 'active' : 'default',
        },
        signal,
      );
    if (!offline && kind === 'item') return await operations.itemIcon({ ...scope, id: Number(id) }, signal);
    return await operations.portrait({ ...scope, champion: name }, signal);
  } finally {
    if (limited) {
      active--;
      queue.values().next().value?.();
    }
  }
}

function discard(key: string, image: ImageRequest) {
  images.delete(key);
  image.controller.abort();
  void image.result.then((url) => {
    if (url) URL.revokeObjectURL(url);
  });
}

function clearPortraits(library = false) {
  generation++;
  if (!library) {
    prepared?.dispose();
    prepared = undefined;
  }
  for (const [key, image] of images) {
    if (!library || key.startsWith('library:')) discard(key, image);
  }
}

lifetime.addEventListener('abort', () => clearPortraits(), { once: true });
export function clearLibraryPortraits() {
  clearPortraits(true);
}

export function setPortraitSource(source: Source) {
  clearPortraits();
  currentScope = source.scope;
  remote = !!source.manifest;
  prepared = portraitBatch(source);
  unavailable = !!source.manifest && !source.manifest.lcu && !source.metadata_locale;
}

function createImage(key: string) {
  const controller = new AbortController();
  const image: ImageRequest = {
    controller,
    users: 0,
    done: false,
    result: read(key, controller.signal)
      .then((blob) => (blob.size ? URL.createObjectURL(blob) : null))
      .catch((error) => {
        if (error instanceof ServiceDisconnected && images.get(key) === image) images.delete(key);
        return null;
      })
      .finally(() => {
        image.done = true;
      }),
  };
  return image;
}

export function releaseIdlePortraits(keep = 0) {
  if (!remote) return;
  for (const [key, image] of images) {
    if (images.size <= keep) break;
    if (!image.users) discard(key, image);
  }
}

export function portraitReady(key: string) {
  return prepared?.ready(key) || images.get(key)?.done;
}

export function preparedPortraits(key: string) {
  return prepared?.owns(key) ? prepared : undefined;
}

export async function portraitImage(key: string, signal: AbortSignal) {
  if (prepared?.owns(key)) return prepared.image(key, signal);
  const url = await portraitUrl(key, signal);
  if (!url || signal.aborted) return null;
  const image = new Image();
  image.src = url;
  await image.decode();
  return signal.aborted ? null : image;
}

// 名单、中栏和原皮配色共用同一份请求。最后一位使用者离开才可取消，不能撤销仍在显示的 URL。
export function portraitUrl(key: string, signal: AbortSignal) {
  if (signal.aborted || !has('portraits') || (key.startsWith('item:') && !has('items')))
    return Promise.resolve(null);
  if (unavailable && !key.startsWith('library:')) return Promise.resolve(null);
  if (prepared?.owns(key)) return prepared.url(key, signal);
  const image = images.get(key) ?? createImage(key);
  images.delete(key);
  images.set(key, image);
  if (!remote) return image.result;
  image.users++;
  signal.addEventListener(
    'abort',
    () => {
      if (images.get(key) !== image || --image.users) return;
      if (!image.done) discard(key, image);
      releaseIdlePortraits(32);
    },
    { once: true },
  );
  return image.result;
}
