import type { CoverQuery } from '../../contract/v1';
import { t } from '../shared/i18n';
import { operations } from '../shared/operations';
import { cancellationOf, cancelRead, type Cancellation } from '../shared/read-progress';

export type PictureStatus =
  { state: 'loading'; signal?: AbortSignal } | { state: 'missing' } | { state: 'failed'; error: unknown } | null;

type Picture = {
  controller: AbortController;
  result: Promise<HTMLImageElement | null>;
  users: number;
  done: boolean;
  bytes: number;
  url?: string;
};
type Report = (signal: AbortSignal) => void;
const pictures = new Map<string, Picture>();
let session = new AbortController();
export const pictureLifetime = () => session.signal;
let retained = 0;
const maxBytes = 32 * 1024 * 1024;

// 主图、右栏与缩略图按实际裁切规格共享，声音目录的 stamp 不是图片身份。
export function pictureKey(scope: CoverQuery) {
  const { client, source_ref, source_stamp, library, locale, champion, map, skin_ids, skin_art } = scope;
  return JSON.stringify([client, source_ref, source_stamp, library, locale, champion, map, skin_ids, skin_art]);
}

function remove(key: string, picture: Picture, cause?: Cancellation) {
  if (pictures.get(key) !== picture) return;
  pictures.delete(key);
  retained -= picture.bytes;
  if (!picture.done && cause) cancelRead(picture.controller, cause);
  if (picture.url) URL.revokeObjectURL(picture.url);
}

export function clearPictures(cause: Cancellation = 'source') {
  // 可变目录可能在同一次检索中换了凭据。已经显示或解码中的旧图都退出本轮。
  cancelRead(session, cause);
  session = new AbortController();
  for (const [key, picture] of pictures) remove(key, picture, cause);
}

function trim() {
  for (const [key, picture] of pictures) {
    if (retained <= maxBytes && pictures.size <= 24) break;
    if (picture.done && !picture.users) remove(key, picture);
  }
}

async function decode(scope: CoverQuery, picture: Picture) {
  const { signal } = picture.controller;
  signal.throwIfAborted();
  const blob = await operations.cover(scope, signal);
  signal.throwIfAborted();
  if (!blob.size) return null;
  const image = new Image();
  image.alt = '';
  image.src = picture.url = URL.createObjectURL(blob);
  try {
    await image.decode();
  } catch {
    signal.throwIfAborted();
    throw new Error(t('图片无法解码。', 'The image could not be decoded.'));
  }
  signal.throwIfAborted();
  // 计入压缩图和解码后的 RGBA 像素；仍被使用的图片在最后一处释放后才参与淘汰。
  picture.bytes = blob.size + image.naturalWidth * image.naturalHeight * 4;
  retained += picture.bytes;
  return image;
}

function start(scope: CoverQuery, key: string) {
  const picture: Picture = {
    controller: new AbortController(),
    users: 0,
    done: false,
    bytes: 0,
    result: Promise.resolve()
      .then(() => decode(scope, picture))
      .then(
        (image) => {
          picture.done = true;
          trim();
          return image;
        },
        (error) => {
          remove(key, picture);
          throw error;
        },
      ),
  };
  return picture;
}

async function acquire(scope: CoverQuery, signal: AbortSignal, report?: Report) {
  signal.throwIfAborted();
  const key = pictureKey(scope);
  const picture = pictures.get(key) ?? start(scope, key);
  pictures.delete(key);
  pictures.set(key, picture);
  picture.users++;
  const release = () => {
    if (--picture.users || pictures.get(key) !== picture) return;
    if (picture.done) trim();
    else remove(key, picture, cancellationOf(signal) ?? 'dialog');
  };
  signal.addEventListener('abort', release, { once: true });
  if (!picture.done) report?.(picture.controller.signal);
  const decoded = await picture.result;
  signal.throwIfAborted();
  return decoded;
}

export async function loadPicture(scope: CoverQuery, signal: AbortSignal, report?: Report) {
  let art = scope.skin_art;
  let image = await acquire(scope, signal, report);
  // 明确无图时才尝试同一款的备用规格。请求失败和损坏保留原始原因，交由用户重试。
  if (!image && scope.skin_art) {
    art = scope.skin_art === 'tile' ? 'loading' : 'tile';
    image = await acquire({ ...scope, skin_art: art }, signal, report);
  }
  signal.throwIfAborted();
  if (!image) return null;
  // 多个视图需要独立的 DOM 节点，但用同一已解码资源及对象地址。
  const copy = image.cloneNode() as HTMLImageElement;
  // 部分浏览器在克隆后的下一次资源更新才提供尺寸，取色和裁切要等到此时。
  if (!copy.complete) {
    await new Promise<void>((resolve) => {
      function finish() {
        copy.onload = copy.onerror = null;
        signal.removeEventListener('abort', finish);
        resolve();
      }
      copy.onload = copy.onerror = finish;
      signal.addEventListener('abort', finish, { once: true });
    });
    signal.throwIfAborted();
  }
  if (!copy.naturalWidth) throw new Error(t('图片无法显示。', 'The image could not be displayed.'));
  return { image: copy, art };
}
