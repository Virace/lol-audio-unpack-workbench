import { useLayoutEffect, useRef, useState } from 'react';
import type { SkinArt, SourceScope } from '../../contract/v1/operations';
import { dialogSignal } from '../shared/dialog';
import { cancelRead } from '../shared/read-progress';
import { loadPicture, pictureLifetime, type PictureStatus } from './pictures';
import { PictureFeedback } from './SkinFeedback';
import type { Variant } from './skin-model';

export function skinPictures(scope: SourceScope, lifetime: AbortSignal) {
  const session = dialogSignal();
  return async (champion: string, number: number, art: SkinArt, signal: AbortSignal) => {
    lifetime.throwIfAborted();
    // 切换到目标音频会先撤销原列表，弹窗在新封面接管后再放掉它的图片订阅。
    const picture = await loadPicture(
      { ...scope, champion, skin_ids: [number], skin_art: art },
      AbortSignal.any([session, signal]),
    );
    lifetime.throwIfAborted();
    return picture;
  };
}

type Picture = {
  load: ReturnType<typeof skinPictures>;
  variant: Variant;
  art: SkinArt;
};

export function SkinPicture({ load, variant: { alias, skin }, art }: Picture) {
  const frame = useRef<HTMLSpanElement>(null);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<PictureStatus>(null);
  useLayoutEffect(() => {
    const host = frame.current!;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, pictureLifetime()]);
    setStatus(null);
    const timer = window.setTimeout(() => {
      if (!signal.aborted) setStatus({ state: 'loading' });
    }, 135);
    async function show() {
      const picture = await load(alias, skin, art, signal);
      if (signal.aborted) return;
      if (!picture) {
        host.replaceChildren();
        return setStatus({ state: 'missing' });
      }
      const { image: img, art: kind } = picture;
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
      setStatus(null);
    }
    void show()
      .catch((error) => {
        if (signal.aborted) return;
        host.replaceChildren();
        setStatus({ state: 'failed', error });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      cancelRead(controller, 'out-of-view');
    };
  }, [load, alias, skin, art, retry]);
  return (
    <>
      <span
        ref={frame}
        className="skin-picture"
        aria-hidden="true"
        data-loading={status?.state === 'loading' || undefined}
      />
      <PictureFeedback
        status={status}
        view={art === 'centered' ? 'slide' : 'card'}
        skin={skin}
        retry={() => setRetry((n) => n + 1)}
      />
    </>
  );
}
