import { lifetime } from './runtime';
import { cancelDeferred, cancelRead, deferWhileReading, type Cancellation } from './read-progress';
import type { Source } from './game-source';

export type PortraitRead = (key: string, signal: AbortSignal, group: AbortSignal) => Promise<Blob>;
type Progress = {
  total: number;
  completed: number;
  missing: number;
  failed: number;
  paused: boolean;
  front: boolean;
  running: boolean;
};

const prepared = new WeakMap<Source, PortraitBatch>();
export function portraitBatch(source: Source) {
  return prepared.get(source);
}

const byteLimit = 32 * 1024 * 1024;
const maxImages = 768;
const sliceMs = 8;

// 每个候选来源保留一份压缩图和少量解码对象。提交后原样交给左栏，不进入按可见行淘汰的缓存。
export class PortraitBatch {
  private readonly images = new Map<string, string | null>();
  private readonly sizes = new Map<string, number>();
  private readonly decoded = new Map<string, Promise<HTMLImageElement>>();
  private waiting = new Set<string>();
  private readonly failures = new Set<string>();
  private readonly active = new Map<string, Promise<void>>();
  private readonly front = new Set<string>();
  private readonly changes = new EventTarget();
  private readonly listeners = new Set<() => void>();
  private readonly total: number;
  private snapshot: Progress;
  private scheduled = 0;
  private resumeTimer = 0;
  private lastPump = -Infinity;
  private burstStart = 0;
  private bytes = 0;
  private missing = 0;
  private streak = 0;
  private paused = false;
  private background = false;
  private closed = false;
  private controller = new AbortController();
  readonly group = new AbortController();

  constructor(
    keys: string[],
    first: number,
    private read: PortraitRead,
    private readonly concurrency: number,
  ) {
    for (const key of keys.slice(0, maxImages)) {
      if (this.waiting.size < first) this.front.add(key);
      this.waiting.add(key);
    }
    this.total = this.waiting.size;
    this.snapshot = this.progress();
    lifetime.addEventListener('abort', this.dispose, { once: true });
  }

  private progress(): Progress {
    return {
      total: this.total,
      completed: this.images.size,
      missing: this.missing,
      failed: this.failures.size,
      paused: this.paused,
      front: !this.front.size,
      running: !!this.active.size || (!this.paused && !!this.waiting.size),
    };
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  state = () => this.snapshot;
  private publish = () => {
    clearTimeout(this.scheduled);
    this.scheduled = 0;
    if (this.closed) return;
    this.snapshot = this.progress();
    for (const listener of this.listeners) listener();
  };
  private changed() {
    if (this.closed) return;
    if (!this.active.size && (!this.waiting.size || this.paused)) this.publish();
    else if (!this.scheduled) this.scheduled = window.setTimeout(this.publish, 100);
  }

  private decode(key: string, url: string) {
    let ready = this.decoded.get(key);
    if (!ready) {
      const image = new Image();
      image.src = url;
      ready = image.decode().then(() => image);
      this.decoded.set(key, ready);
      if (this.decoded.size > 36) this.decoded.delete(this.decoded.keys().next().value!);
    }
    return ready;
  }
  private async load(key: string, signal: AbortSignal) {
    let url: string | undefined;
    try {
      const blob = await this.read(key, signal, this.group.signal);
      signal.throwIfAborted();
      if (blob.size) {
        if (this.bytes + blob.size > byteLimit) throw new RangeError('Portrait cache full');
        this.bytes += blob.size;
        this.sizes.set(key, blob.size);
        url = URL.createObjectURL(blob);
        if (this.front.has(key)) await this.decode(key, url);
        signal.throwIfAborted();
      } else this.missing++;
      this.images.set(key, url ?? null);
      // 失败后仍属于首屏，重试成功也必须等解码完成才能交接。
      this.front.delete(key);
      this.streak = 0;
    } catch {
      this.release(key, url);
      if (signal.aborted) {
        if (!this.closed) this.waiting.add(key);
        return;
      }
      this.failures.add(key);
      // 同一个网络故障不必让余下的每个英雄都走完各自的重试与超时。
      if (++this.streak >= 6) this.paused = true;
    } finally {
      this.active.delete(key);
      this.changes.dispatchEvent(new Event(key));
      this.pump();
      this.changed();
    }
  }
  private release(key: string, url?: string) {
    if (url) URL.revokeObjectURL(url);
    this.bytes -= this.sizes.get(key) ?? 0;
    this.sizes.delete(key);
    this.decoded.delete(key);
  }
  private pump = () => {
    if (this.closed || this.paused || this.resumeTimer || !this.waiting.size) return;
    if (this.background && deferWhileReading(this.pump)) return;
    const limit = this.background ? 2 : this.concurrency;
    if (this.active.size >= limit) return;

    // 缓存连续命中时，分批补充队列，给绘制和取消留出机会。网络等待后直接补位。
    const now = performance.now();
    if (now - this.lastPump >= sliceMs) this.burstStart = now;
    this.lastPump = now;
    if (!document.hidden && now - this.burstStart >= sliceMs) {
      this.resumeTimer = window.setTimeout(() => {
        this.resumeTimer = 0;
        this.burstStart = performance.now();
        this.pump();
      }, 0);
      return;
    }
    while (this.active.size < limit && this.waiting.size) {
      const key = this.waiting.values().next().value!;
      this.waiting.delete(key);
      this.active.set(key, this.load(key, this.controller.signal));
    }
  };
  async image(key: string, signal: AbortSignal) {
    const url = await this.url(key, signal);
    return url && !signal.aborted ? this.decode(key, url) : null;
  }
  start() {
    this.pump();
  }
  adopt(source: Source, read: PortraitRead) {
    this.background = true;
    this.read = read;
    prepared.set(source, this);
    // 仅等待已发出的候选读取。余下项目走正式来源，已核实的字节不必再取。
    const pending = Promise.all([...this.active.values()]);
    this.pump();
    return pending;
  }
  pause = () => {
    this.paused = true;
    cancelRead(this.controller, 'user');
    this.publish();
  };
  retry = () => {
    if (this.closed || this.active.size) return;
    this.controller = new AbortController();
    this.paused = false;
    this.streak = 0;
    this.waiting = new Set([...this.failures, ...this.waiting]);
    this.failures.clear();
    this.pump();
    this.publish();
  };
  dispose = (reason?: Event | Cancellation) => {
    if (this.closed) return;
    this.closed = true;
    lifetime.removeEventListener('abort', this.dispose);
    cancelDeferred(this.pump);
    cancelRead(this.controller, typeof reason === 'string' ? reason : lifetime.aborted ? 'closed' : 'source');
    this.group.abort();
    clearTimeout(this.resumeTimer);
    clearTimeout(this.scheduled);
    for (const url of this.images.values()) if (url) URL.revokeObjectURL(url);
    this.images.clear();
    this.decoded.clear();
    this.listeners.clear();
  };

  owns(key: string) {
    return this.images.has(key) || this.waiting.has(key) || this.active.has(key) || this.failures.has(key);
  }
  ready(key: string) {
    return this.images.has(key);
  }
  initial(key: string) {
    return this.decoded.has(key) ? this.images.get(key) : undefined;
  }
  watch(key: string, listener: () => void, signal: AbortSignal) {
    this.changes.addEventListener(key, listener, { signal });
  }
  async url(key: string, signal: AbortSignal) {
    const url = this.images.get(key);
    if (!url || signal.aborted) return null;
    try {
      await this.decode(key, url);
      return this.closed || signal.aborted ? null : url;
    } catch {
      if (!this.closed && this.images.get(key) === url) {
        this.release(key, url);
        this.images.delete(key);
        this.failures.add(key);
        this.changed();
      }
      return null;
    }
  }
}
