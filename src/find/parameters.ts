import { online, RequestFailure, ServiceDisconnected, errorText, errorWithId } from '../shared/http';
import { t } from '../shared/i18n';
import { $, toast } from '../shared/common';
import { operations } from '../shared/operations';
import { has } from '../shared/runtime';
import { cancelRead } from '../shared/read-progress';
import { mode } from '../shared/navigation';
import { loadingTrack, subscribePreview } from '../player/preview-activity';
import { settings } from '../settings/preferences';
import type { AudioInfo, Track } from '../shared/track-types';
import type { Probe } from '../../contract/v1/operations';

type Failure = Extract<Probe, { error: string }>;
type Reading = { pending: true; signal?: AbortSignal };
type Ready = Track & { stamp: string };
type Job = { tracks: Ready[]; controller?: AbortController };
type Notice = { issues: Failure[]; available: number; retrying: number };

// 探测要打开完整原件。只让一条大音频占用额外内存，其他名额仍可用于短音效。
const large = (track: Track) => (track.bytes ?? Infinity) > 4 * 1024 ** 2;

// 同一音频可在多个事件和详情同时出现，按轨道对象订阅，避免逐行改写 React 节点。
const subscribers = new WeakMap<Track, Set<() => void>>();
const reading = new WeakMap<Track, Reading>();
const retries = new WeakMap<Track, (track: Track) => void>();
export const audioInfo = (track: Track) => reading.get(track) ?? track.info;
export const retryParameters = (track: Track) => retries.get(track)?.(track);

export function subscribeInfo(track: Track, listener: () => void) {
  const listeners = subscribers.get(track) ?? new Set();
  subscribers.set(track, listeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function pending(track: Track, status?: Reading) {
  if (status) reading.set(track, status);
  else reading.delete(track);
  for (const listener of subscribers.get(track) ?? []) listener();
}

// 同一物理位置可能显示在多条事件下。结果只跟随本次目录中的位置对象。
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
  const canSave = (t: Track) => has('autoSave') && settings.save_visible && !t.scope.library && mode === 'find';
  const needsSave = (t: Track) => canSave(t) && !t.saveAttempted;
  if (probe) {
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

  function retry(track?: Track) {
    if (!probe || !online || signal.aborted || dialog?.open) return;
    for (const entry of wanted()) {
      if ((track && entry !== track) || !failed.has(entry) || reading.has(entry)) continue;
      requested.add(entry);
      pending(entry, queued);
    }
    schedule();
  }

  const hidden = () => background && (dialog?.open || $('find').hidden);
  function schedule() {
    clearTimeout(timer);
    if (!probe || signal.aborted) return;
    if (active.size || requested.size) {
      const targets = wanted();
      for (const { controller, tracks } of active) {
        if (controller && (hidden() || !tracks.some((track) => targets.has(track))))
          cancelRead(controller, dialog?.open ? 'dialog' : 'out-of-view');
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
    const queue = [...new Set([...requested, ...wanted()])].filter((t): t is Ready => {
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
        void run([track], false, true);
      }
      return;
    }
    if (active.size) return;
    // 本机仍按同一来源和入库意图分批。重试只读参数，不能重复提交入库。
    const { scope, stamp } = queue[0];
    const retrying = requested.has(queue[0]);
    const save = !retrying && needsSave(queue[0]);
    const batch = queue
      .filter(
        (t) =>
          t.scope === scope &&
          t.stamp === stamp &&
          requested.has(t) === retrying &&
          (retrying || needsSave(t) === save),
      )
      .slice(0, 16);
    void run(batch, save, retrying);
  }

  async function run(batch: Ready[], save: boolean, cancellable: boolean) {
    const { scope, stamp } = batch[0];
    const items = batch.map(({ id, source }) => ({ id, source }));
    const controller = cancellable ? new AbortController() : undefined;
    const job = { controller, tracks: batch };
    active.add(job);
    const read = AbortSignal.any(controller ? [signal, controller.signal] : [signal]);
    const status: Reading = { pending: true, signal: read };
    try {
      for (const track of batch) {
        if (save) track.saveAttempted = true;
        if (!track.info || 'error' in track.info) pending(track, status);
      }
      const results = await operations.parameters({ scope, stamp, items, save }, read);
      if (read.aborted) return;
      if (results.length !== batch.length)
        throw new Error(
          t('返回的音频参数与请求数量不符。', 'The number of audio details did not match the request.'),
        );
      const failure = results.find((item) => 'saveError' in item && item.saveError);
      if (save && results.some((item) => !('saveError' in item) || !item.saveError))
        window.dispatchEvent(new Event('library-changed'));
      if (failure && 'error' in failure)
        toast(t('部分声音未能入库 · ', 'Some sounds could not be saved to the library · ') + errorWithId(failure));
      batch.forEach((t, i) => {
        if (!('error' in results[i]) || !t.info || 'error' in t.info) setInfo(t, results[i]);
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
    for (const { controller } of active) if (controller && !signal.aborted) cancelRead(controller, 'selection');
    observer?.disconnect();
    visible.clear();
    selected = null;
    for (const track of requested) if (reading.get(track) === queued) pending(track);
    requested.clear();
    for (const track of failed.keys()) if (retries.get(track) === retry) retries.delete(track);
    failed.clear();
    issues = undefined;
    report();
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
      observed.set(row, track);
      if (!track.issue) observer?.observe(row);
    },
    unobserve(row: HTMLElement) {
      observer?.unobserve(row);
      observed.delete(row);
      if (visible.delete(row) && (active.size || failed.size)) schedule();
    },
    select(track: Track | null) {
      selected = track;
      if (track) rememberFailure(track);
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
      setInfo(selected, state);
      report();
    },
  };
}
