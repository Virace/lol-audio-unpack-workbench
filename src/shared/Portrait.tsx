import { Icon } from './Icon';
import { label } from './labels';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useOnline } from './http';
import { portraitImage, portraitGeneration, portraitReady, remotePortraits, preparedPortraits } from './portraits';

type Entry = {
  id?: string | number;
  name?: string;
  group?: string;
  number?: number;
  icon?: unknown;
  offline?: boolean;
};
const visible = new WeakMap<Element, (shown: boolean) => void>();
const observer = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    visible.get(target)?.(isIntersecting);
  }
});

// 只有可见的头像会请求本地资源。卸载、换源或复用同一行时忽略迟到结果。
function ImageSlot({
  name,
  fallback,
  className,
  size,
}: {
  name: string;
  fallback?: ReactNode;
  className?: string;
  size?: number;
}) {
  const node = useRef<HTMLSpanElement>(null);
  const batch = preparedPortraits(name);
  const [url, setUrl] = useState(() => batch?.initial(name) ?? '');
  const connected = useOnline();
  useEffect(() => {
    if (!connected) return;
    const target = node.current!;
    const roster = remotePortraits() && !!target.closest('#roster');
    let pending: AbortController | undefined;
    let timer: number | undefined;
    const load = async (signal: AbortSignal) => {
      try {
        const image = await portraitImage(name, signal);
        if (!signal.aborted && image) setUrl(image.src);
      } catch {
        return;
      }
    };
    function release() {
      clearTimeout(timer);
      pending?.abort();
      pending = undefined;
    }
    visible.set(target, (shown) => {
      if (!shown) {
        if (roster && pending) {
          release();
          setUrl('');
        }
        return;
      }
      if (pending) return;
      pending = new AbortController();
      const { signal } = pending;
      if (batch) {
        batch.watch(name, () => void load(signal), signal);
        void load(signal);
      } else if (roster && !portraitReady(name)) timer = window.setTimeout(() => void load(signal), 140);
      else {
        if (!roster) observer.unobserve(target);
        void load(signal);
      }
    });
    observer.observe(target);
    return () => {
      release();
      observer.unobserve(target);
      visible.delete(target);
    };
  }, [name, connected, batch]);
  return (
    <span
      className={className}
      style={size ? { width: size, height: size } : undefined}
      ref={node}
      data-portrait={name}
    >
      {url ? <img alt="" src={url} /> : fallback}
    </span>
  );
}

export function Portrait({ entry, size = 28 }: { entry: Entry; size?: number }) {
  const style = { width: size, height: size };
  const prefix = entry.offline ? 'library:' : '';
  const generation = portraitGeneration();
  if (entry.group === 'map') {
    if (!entry.number)
      return (
        <span className="av common-icon" style={style}>
          <Icon name="layers" size={Math.round(size * 0.92)} />
        </span>
      );
    const key = prefix + 'map:' + entry.number;
    return (
      <span
        key={key + generation}
        className="av mode-icon"
        style={style}
        title={label('map_number') + ' ' + entry.number}
      >
        <ImageSlot name={key} fallback={<Icon name="map" size={Math.round(size * 0.75)} />} />
        <ImageSlot name={key + ':active'} />
      </span>
    );
  }
  const photo = entry.offline
    ? entry.group === 'champion' && entry.id
    : (entry.group === 'champion' && entry.number) || entry.icon;
  const key = prefix + (entry.group === 'item' ? 'item:' + entry.number : entry.id);
  const fallback = <Icon name={entry.group === 'item' ? 'item' : 'champion'} size={Math.round(size * 0.72)} />;
  return photo ? (
    <ImageSlot key={key + ':' + generation} name={key} fallback={fallback} className="av" size={size} />
  ) : (
    <span className="av" style={style}>
      {fallback}
    </span>
  );
}
