import { useEffect, useRef, useState } from 'react';
import type { SkinArt, SourceScope } from '../../contract/v1/operations';
import { dialogSignal } from '../shared/dialog';
import { t } from '../shared/i18n';
import { operations } from '../shared/operations';
import type { Variant } from './skin-model';

// 只在当前弹窗内缓存压缩图。不能用英雄别名或皮肤编号跨版本复用。
export function skinPictures(scope: SourceScope, lifetime: AbortSignal) {
  const cache = new Map<string, Blob>();
  const session = AbortSignal.any([lifetime, dialogSignal()]);
  let bytes = 0;
  return async (champion: string, number: number, art: SkinArt, signal: AbortSignal) => {
    session.throwIfAborted();
    const key = JSON.stringify([champion, number, art]);
    const cached = cache.get(key);
    if (cached) return cached;
    const request = AbortSignal.any([signal, session]);
    const image = await operations.cover({ ...scope, champion, skin_ids: [number], skin_art: art }, request);
    request.throwIfAborted();
    if (!cache.has(key) && image.size <= 4 * 1024 * 1024) {
      cache.set(key, image);
      bytes += image.size;
      while (cache.size > 24 || bytes > 10 * 1024 * 1024) {
        const oldest = cache.keys().next().value!;
        bytes -= cache.get(oldest)!.size;
        cache.delete(oldest);
      }
    }
    return image;
  };
}

type Picture = {
  load: ReturnType<typeof skinPictures>;
  variant: Variant;
  art: SkinArt;
};

export function SkinPicture({ load, variant: { alias, skin }, art }: Picture) {
  const frame = useRef<HTMLSpanElement>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const host = frame.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    setMissing(false);
    async function show() {
      let kind = art;
      let data = await load(alias, skin, kind, signal);
      // 个别加载图的附带资料超过图片上限，只在同一款式内换用另一种缩略图。
      if (!data.size && art !== 'centered') {
        kind = art === 'loading' ? 'tile' : 'loading';
        data = await load(alias, skin, kind, signal);
      }
      signal.throwIfAborted();
      if (!data.size) return false;
      const img = new Image();
      img.alt = '';
      url = URL.createObjectURL(data);
      img.src = url;
      await img.decode();
      signal.throwIfAborted();
      // 炫彩是透明立绘，不能像普通原画那样裁剪放大。
      if (
        (img.naturalWidth < img.naturalHeight && kind !== 'loading') ||
        (kind === 'loading' && img.naturalWidth / img.naturalHeight > 0.75)
      )
        img.className = 'skin-cutout';
      const previous = host.lastElementChild;
      if (art === 'centered' && previous && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        // 下一张已解码再叠化。快速翻页至多保留当前和上一帧，迟到的请求不进场。
        if (host.firstElementChild !== previous) host.firstElementChild?.remove();
        host.append(img);
        void Promise.allSettled(img.getAnimations().map((animation) => animation.finished)).then(() =>
          previous.remove(),
        );
      } else host.replaceChildren(img);
      return true;
    }
    show()
      .catch(() => false)
      .then((ok) => {
        if (!signal.aborted && !ok) {
          host.replaceChildren();
          setMissing(true);
        }
      });
    return () => {
      controller.abort();
      // 卡片可能在滚动后才进入可见区域，保留地址直至换图或离开预取窗口。
      if (url) URL.revokeObjectURL(url);
    };
  }, [load, alias, skin, art]);
  return (
    <>
      <span ref={frame} className="skin-picture" aria-hidden="true" />
      {missing && <span className="skin-missing">{t('暂无图片', 'No artwork')}</span>}
    </>
  );
}
