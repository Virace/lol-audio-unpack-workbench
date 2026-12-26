import { compareSnapshots } from './compare';
import { decodeSnapshot, HistoryError, parseDirectory, validateSnapshot } from './validation';
import type { Directory, Entry, Snapshot } from './types';

const indexPath = '/audio-data/v1/index.json';
type Readable = Extract<Entry, { snapshot: object }>;
type Endpoint = { entry: Readable; data: Snapshot };
type Session = {
  status: 'compared';
  revision: number;
  left: Endpoint;
  right: Endpoint;
  report: ReturnType<typeof compareSnapshots>;
};

// 对外展示和下次复用的是同一份已核验数据，不允许调用者改写来源或缓存结果。
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function select(index: Directory, key: string) {
  const entry =
    key === 'pbe'
      ? index.pbe
      : key === 'latest'
        ? index.live.at(-1)
        : index.live.find((e) => e.pair.patch === key);
  if (entry) return { key, entry, status: entry.coverage.status, gaps: [] };
  const gaps = index.gaps.filter((g) =>
    key === 'pbe' ? g.channel === 'pbe' : g.channel === 'live' && (key === 'latest' || key === g.patch),
  );
  return { key, status: 'gap' as const, gaps, entry: null };
}

async function request(path: string, signal: AbortSignal, etag?: string) {
  try {
    const response = await fetch(path, {
      signal,
      mode: 'same-origin',
      credentials: 'omit',
      redirect: 'error',
      cache: path === indexPath ? 'no-cache' : 'default',
      headers: etag ? { 'If-None-Match': etag } : undefined,
    });
    signal.throwIfAborted();
    if (etag && response.status === 304) return null;
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (
      response.status !== 200 ||
      (path !== indexPath && (type !== 'application/gzip' || response.headers.has('Content-Encoding')))
    )
      throw new HistoryError('response', path);
    const bytes = await response.arrayBuffer();
    signal.throwIfAborted();
    return { bytes, etag: response.headers.get('ETag') ?? undefined };
  } catch {
    signal.throwIfAborted();
    throw new HistoryError('response', path);
  }
}

export class AudioHistory {
  #current?: AbortController;
  #directory?: Directory;
  #etag?: string;
  #session?: Session;

  get directory() {
    return this.#directory;
  }
  get session() {
    return this.#session;
  }

  cancel() {
    this.#current?.abort();
    this.#current = undefined;
  }

  close() {
    this.cancel();
    this.#session = undefined;
    this.#directory = undefined;
    this.#etag = undefined;
  }

  #start() {
    this.cancel();
    this.#current = new AbortController();
    return this.#current.signal;
  }

  async refresh() {
    const signal = this.#start();
    const response = await request(indexPath, signal, this.#etag);
    signal.throwIfAborted();
    if (!response && this.#directory) return this.#directory;
    if (!response) throw new HistoryError('response', indexPath);
    try {
      const json = new TextDecoder('utf-8', { fatal: true }).decode(response.bytes);
      this.#directory = freeze(parseDirectory(JSON.parse(json)));
      this.#etag = response.etag;
      return this.#directory;
    } catch (error) {
      if (error instanceof HistoryError) throw error;
      throw new HistoryError('directory', indexPath);
    }
  }

  select(key: string) {
    if (!this.#directory) throw new HistoryError('directory', indexPath);
    return select(this.#directory, key);
  }

  async #read(entry: Readable, signal: AbortSignal) {
    const { sha256, bytes, url } = entry.snapshot;
    const last = this.#session;
    const cached = last && [last.left, last.right].find((e) => e.entry.snapshot.sha256 === sha256);
    if (cached) {
      if (bytes !== cached.entry.snapshot.bytes) throw new HistoryError('length', url);
      return validateSnapshot(entry, cached.data);
    }
    const response = await request(url, signal);
    if (!response) throw new HistoryError('response', url);
    return decodeSnapshot(entry, response.bytes);
  }

  // 比较期间不追踪已移动的 latest 或 pbe 指针。切换必须由调用方显式发起。
  async open(leftKey: string, rightKey: string) {
    const signal = this.#start();
    const index = this.#directory;
    if (!index) throw new HistoryError('directory', indexPath);
    const left = select(index, leftKey),
      right = select(index, rightKey);
    const a = left.entry,
      b = right.entry;
    if (!a?.snapshot || !b?.snapshot)
      return { status: 'incomplete' as const, revision: index.revision, left, right };
    if (a.rulesRevision !== b.rulesRevision) throw new HistoryError('rules');
    try {
      const first = this.#read(a, signal);
      const second = a === b ? first : this.#read(b, signal);
      const [before, after] = await Promise.all([first, second]);
      signal.throwIfAborted();
      const last = this.#session;
      const report =
        last && last.left.data === before && last.right.data === after
          ? last.report
          : compareSnapshots(before, after);
      const session: Session = {
        status: 'compared',
        revision: index.revision,
        left: { entry: a, data: before },
        right: { entry: b, data: after },
        report,
      };
      this.#session = freeze(session);
      return this.#session;
    } catch (error) {
      signal.throwIfAborted();
      this.cancel();
      throw error;
    }
  }
}
