import { online, RequestFailure, ServiceDisconnected, errorText, errorWithId } from '../shared/http';
import { t } from '../shared/i18n';
import { $, toast } from '../shared/common';
import { operations } from '../shared/operations';
import { has, originalRequest } from '../shared/runtime';
import { cancelRead } from '../shared/read-progress';
import { mode } from '../shared/navigation';
import { loadingTrack, PreviewSaved, subscribePreview } from '../player/preview-activity';
import { settings } from '../settings/preferences';
import type { AudioInfo, Track } from '../shared/track-types';
import type { Probe } from '../../contract/v1/operations';

type Failure = Extract<Probe, { error: string }>;
type Reading = { pending: true; signal?: AbortSignal };
type Ready = Track & { stamp: string };
type Job = { tracks: Track[]; controller?: AbortController; saved?: Map<Track, string> };
type Notice = { issues: Failure[]; available: number; retrying: number };

// 探测要打开完整原件。只让一条大音频占用额外内存，其他名额仍可用于短音效。
const large = (track: Track) => (track.bytes ?? Infinity) > 4 * 1024 ** 2;

// 同一音频可在多个事件和详情同时出现，按轨道对象订阅，避免逐行改写 React 节点。
const subscribers = new WeakMap<Track, Set<() => void>>();
const reading = new WeakMap<Track, Reading>();
const retries = new WeakMap<Track, (track: Track) => void>();
// 勾选清单使用脱离事件图的快照。只在当前目录存活时把快照的参数订阅指向原位置。
const aliases = new WeakMap<Track, { positions: Map<string, Track>; key: string }>();
// version 是收藏或清单快照的显示标签，不能用来拆分同一条目录记录。
function positionKey(t: Track) {
  return JSON.stringify([t.scope, t.stamp, t.position ?? [t.id, t.source]]);
}
function primary(track: Track) {
  const link = aliases.get(track);
  return link?.positions.get(link.key) ?? track;
}
export function audioInfo(track: Track) {
  const original = primary(track);
  return reading.get(original) ?? original.info;
}
export function retryParameters(track: Track) {
  const original = primary(track);
  retries.get(original)?.(original);
}

export function subscribeInfo(track: Track, listener: () => void) {
  const original = primary(track);
  const listeners = subscribers.get(original) ?? new Set();
  subscribers.set(original, listeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(track: Track) {
  for (const listener of subscribers.get(track) ?? []) listener();
}
function pending(track: Track, status?: Reading) {
  if (status) reading.set(track, status);
  else reading.delete(track);
  notify(track);
}

// 一个检索会话只索引实际出现过的位置。切源和重开不会复用上一份凭据或未完成的结果。
export function watchParameters(signal: AbortSignal) {
  const observed = new WeakMap<Element, Track>();
  const visible = new Map<Element, Track>();
  const failed = new Map<Track, Failure>();
  const requested = new Set<Track>();
  const queued: Reading = { pending: true };
  const listeners = new Set<() => void>();
  let notice: Notice | undefined;
  let issues: Failure[] | undefined;
  let selected: Track | null = null;
  let timer: number | undefined;
  const active = new Set<Job>();
  const probe = has('parameters');
  const background = !has('setup') && probe && !has('autoSave');
  const dialog = background ? document.querySelector<HTMLDialogElement>('#dialog') : null;
  const positions = new Map<string, Track>();
  function reference(t: Track) {
    if (!probe || !t.stamp || t.issue || t.scope.library) return t;
    const key = positionKey(t);
    const known = positions.get(key);
    if (!known) {
      aliases.delete(t);
      positions.set(key, t);
      return t;
    }
    if (known !== t) {
      aliases.set(t, { positions, key });
      if (!known.info && t.info && !('error' in t.info)) known.info = t.info;
    }
    return known;
  }
  const intent = (t: Track) =>
    originalRequest(t, settings.save_visible && mode === 'find' && (!t.saveAttempted || has('retainWem')));
  const needsSave = (t: Track) => !has('retainWem') && !t.saveAttempted && intent(t).save;
  if (probe) {
    if (has('retainWem')) window.addEventListener('library-changed', savedPreview, { signal });
    window.addEventListener('preferences', schedule, { signal });
    window.addEventListener('resume-find', schedule, { signal });
    window.addEventListener('workbench-connection', schedule, { signal });
  }
  if (dialog) {
    // 导出或换源期间不再占用分片读取队列。本机可见即入库的任务不能这样取消。
    const observer = new MutationObserver(schedule);
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    observer.observe($('find'), { attributes: true, attributeFilter: ['hidden'] });
    const unsubscribe = subscribePreview(schedule);
    signal.addEventListener('abort', unsubscribe, { once: true });
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }

  function wanted() {
    return new Set(selected ? [selected, ...visible.values()] : visible.values());
  }

  // 只汇总当前检索中已读取的位置。错误行滚出时不撤掉提示，以免视口高度反复变化。
  function report() {
    if (!failed.size && !notice) return;
    const available = [...wanted()].filter((track) => failed.has(track) && !reading.has(track)).length;
    if (notice && notice.issues === issues && notice.available === available && notice.retrying === requested.size)
      return;
    issues ??= [...failed.values()];
    notice = failed.size ? { issues, available, retrying: requested.size } : undefined;
    for (const listener of listeners) listener();
  }

  function rememberFailure(track: Track) {
    if (!probe || signal.aborted || !track.stamp || track.issue || !track.info || !('error' in track.info)) return;
    if (failed.get(track) === track.info) return;
    failed.set(track, track.info);
    issues = undefined;
    retries.set(track, retry);
  }

  function setInfo(track: Track, info: Probe) {
    track.info = info;
    if ('error' in info && (failed.has(track) || wanted().has(track))) rememberFailure(track);
    else {
      if (failed.delete(track)) issues = undefined;
      retries.delete(track);
    }
    requested.delete(track);
    pending(track);
  }

  function savedPreview(event: Event) {
    if (!(event instanceof PreviewSaved)) return;
    const track = positions.get(positionKey(event.item));
    if (!track) return;
    // 已经发出的取参可能最后才返回。成功回执仅覆盖这一轮保存失败，不影响后续重试。
    for (const job of active)
      if (job.tracks.includes(track)) (job.saved ??= new Map()).set(track, settings.library);
    if (track.info?.retention?.status !== 'failed') return;
    track.info = { ...track.info, retention: { status: 'saved' } };
    if ('error' in track.info) rememberFailure(track);
    notify(track);
    report();
  }

  function retry(track?: Track) {
    if (!probe || !online || signal.aborted || dialog?.open) return;
    for (const entry of track ? [track] : wanted()) {
      if (!failed.has(entry) || reading.has(entry)) continue;
      requested.add(entry);
      pending(entry, queued);
    }
    // 用户可能在可见性回调前按下当前行的重试。
    if (track && requested.has(track)) {
      clearTimeout(timer);
      load();
    } else schedule();
  }

  const hidden = () => background && (dialog?.open || $('find').hidden);
  function schedule() {
    clearTimeout(timer);
    if (!probe || signal.aborted) return;
    if (active.size || requested.size) {
      const targets = wanted();
      if (hidden())
        for (const { controller } of active) {
          if (controller) cancelRead(controller, dialog?.open ? 'dialog' : 'out-of-view');
        }
      for (const track of requested) {
        if (reading.get(track) === queued && (hidden() || !targets.has(track))) {
          requested.delete(track);
          pending(track);
        }
      }
    }
    report();
    if (online && !hidden()) timer = window.setTimeout(load, requested.size ? 0 : background ? 160 : 100);
  }

  function load() {
    timer = undefined;
    if (!online || signal.aborted || hidden()) return;
    const targets = wanted();
    for (const t of requested) targets.add(t);
    // 等新一帧的可见行接管同一位置后才撤掉无订阅的后台读取，开弹窗和切源仍立即中止。
    for (const { controller, tracks } of active) {
      if (controller && !tracks.some((t) => targets.has(t))) cancelRead(controller, 'out-of-view');
    }
    const queue = [...targets].filter((t): t is Ready => {
      if (!t.stamp || t.issue) return false;
      if (requested.has(t)) return reading.get(t) === queued;
      return !reading.has(t) && (!t.info || needsSave(t));
    });
    if (!queue.length) return;
    if (background) {
      // 按位置独立回填，避免一个区间重试拖住整屏。试听自己会返回参数，起播时减少新派发。
      const playing = loadingTrack();
      let hasLarge = [...active].some(({ tracks }) => large(tracks[0]));
      for (const track of queue) {
        if (active.size >= (playing ? 2 : 6)) break;
        if (track.key === playing || (hasLarge && large(track))) continue;
        hasLarge ||= large(track);
        void run([track], { save: false }, true);
      }
      return;
    }
    if (active.size) return;
    // 本机按来源和入库意图分批。只在重取参数时复用实际拿到的 WEM，不能重放旧的显式入库。
    const { scope, stamp } = queue[0];
    const retrying = requested.has(queue[0]);
    const action = (t: Track) => (retrying && !has('retainWem') ? { save: false } : intent(t));
    const request = action(queue[0]);
    const batch: Ready[] = [];
    for (const track of queue) {
      if (track.scope !== scope || track.stamp !== stamp || requested.has(track) !== retrying) continue;
      const policy = action(track);
      if (policy.save !== request.save || policy.retain_wem !== request.retain_wem) continue;
      batch.push(track);
      if (batch.length === 16) break;
    }
    void run(batch, request, retrying);
  }

  async function run(batch: Ready[], request: ReturnType<typeof originalRequest>, cancellable: boolean) {
    const { save, retain_wem } = request;
    const library = settings.library;
    const { scope, stamp } = batch[0];
    const items = batch.map(({ id, source }) => ({ id, source }));
    const controller = cancellable ? new AbortController() : undefined;
    const job: Job = { controller, tracks: batch };
    active.add(job);
    const read = AbortSignal.any(controller ? [signal, controller.signal] : [signal]);
    const status: Reading = { pending: true, signal: read };
    try {
      for (const track of batch) {
        if (save) track.saveAttempted = true;
        if (!track.info || 'error' in track.info) pending(track, status);
      }
      const results = await operations.parameters({ scope, stamp, items, ...request }, read);
      if (read.aborted) return;
      if (results.length !== batch.length)
        throw new Error(
          t('返回的音频参数与请求数量不符。', 'The number of audio details did not match the request.'),
        );
      // 切库不影响同一份游戏音频的参数，但旧库回执不能标记当前库。
      const current = retain_wem && settings.library === library;
      const failure = results.find((item) => 'saveError' in item && item.saveError);
      if (
        (save && results.some((item) => !('saveError' in item) || !item.saveError)) ||
        (current && results.some((item) => item.retention?.status === 'saved'))
      )
        window.dispatchEvent(new Event('library-changed'));
      const unsaved =
        current &&
        results.find(
          (item, i) => item.retention?.status === 'failed' && job.saved?.get(batch[i]) !== settings.library,
        )?.retention;
      if (unsaved && unsaved.status === 'failed')
        toast(t('原件未保存到媒体库 · ', 'Original not saved to the library · ') + errorWithId(unsaved));
      if (failure && 'error' in failure)
        toast(t('部分声音未能入库 · ', 'Some sounds could not be saved to the library · ') + errorWithId(failure));
      batch.forEach((t, i) => {
        const result = results[i];
        const info = 'error' in result && t.info && !('error' in t.info) ? t.info : result;
        if (!retain_wem) return setInfo(t, info);
        let retention = current ? result.retention : t.info?.retention;
        if (job.saved?.get(t) === settings.library) retention = { status: 'saved' };
        setInfo(t, { ...info, retention });
      });
    } catch (error) {
      if (read.aborted || error instanceof ServiceDisconnected) return;
      if (save) toast(errorText(error, t('自动保存失败 · ', 'Auto-save failed · ')));
      // 汇总用业务原因分组，单项仍可查看原始请求编号。
      const failure =
        error instanceof RequestFailure
          ? {
              ...error.record,
              request_id: error.requestId ?? error.record.request_id,
              error: error.record.error || '',
            }
          : {
              get error() {
                return errorText(error);
              },
            };
      for (const track of batch) if (!track.info || 'error' in track.info) setInfo(track, failure);
    } finally {
      for (const track of batch) {
        if (reading.get(track) !== status) continue;
        requested.delete(track);
        pending(track);
      }
      active.delete(job);
      report();
      if (!signal.aborted && timer === undefined) timer = window.setTimeout(load, 0);
    }
  }

  const observer = probe
    ? new IntersectionObserver(
        (entries) => {
          if (signal.aborted) return;
          for (const { target, isIntersecting } of entries) {
            const track = observed.get(target);
            if (isIntersecting && target.isConnected && track) {
              visible.set(target, track);
              rememberFailure(track);
            } else visible.delete(target);
          }
          schedule();
        },
        { root: $('results') },
      )
    : null;
  function reset() {
    clearTimeout(timer);
    timer = undefined;
    if (signal.aborted) positions.clear();
    observer?.disconnect();
    visible.clear();
    selected = null;
    for (const track of requested) if (reading.get(track) === queued) pending(track);
    requested.clear();
    for (const track of failed.keys()) if (retries.get(track) === retry) retries.delete(track);
    failed.clear();
    issues = undefined;
    report();
    if (!signal.aborted && active.size) schedule();
  }
  signal.addEventListener('abort', reset, { once: true });
  return {
    reset,
    retry,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => notice,
    observe(row: HTMLElement, track: Track) {
      const original = reference(track);
      observed.set(row, original);
      rememberFailure(original);
      if (!track.issue) observer?.observe(row);
    },
    unobserve(row: HTMLElement) {
      observer?.unobserve(row);
      observed.delete(row);
      if (visible.delete(row) && (active.size || failed.size)) schedule();
    },
    select(track: Track | null) {
      selected = track && reference(track);
      if (selected) rememberFailure(selected);
      schedule();
    },
    played(state: AudioInfo) {
      if (
        !selected ||
        !state.rate ||
        !state.channels ||
        !state.duration ||
        (selected.info && !('error' in selected.info))
      )
        return;
      setInfo(selected, selected.info?.retention ? { ...state, retention: selected.info.retention } : state);
      report();
    },
  };
}
