import type { PreviewSession, PreviewState, PreviewSaveResult } from '../../contract/v1/playback';
import type { ErrorRecord } from '../../contract/v1/operations';
import { errorText, errorWithId } from '../shared/http';
import { toast } from '../shared/dialog';
import { t } from '../shared/i18n';
import {
  capabilities,
  finishPreview,
  has,
  lifetime,
  listingSignal,
  openPreview,
  originalRequest,
} from '../shared/runtime';
import { cancelRead } from '../shared/read-progress';
import { trackName } from '../shared/track-labels';
import { connectOutput, disconnectOutput } from './devices';
import { settings } from '../settings/preferences';
import { PreviewSaved } from './preview-activity';
import type { Track } from '../shared/track-types';

export type Region = { start: number; end?: number };
export type UnloadReason = 'playback' | 'selection' | 'source' | 'user' | 'closed';
type Options = { volume: number; muted: boolean; loop: boolean };
type Callbacks = {
  update(): void;
  ended(): void;
  error(reason: string): void;
};

const idle: PreviewState = { phase: 'idle', position: 0, duration: null };

// 保存任务比试听会话更长。只留下标题信息，避免持有整套事件图。
async function reportSave(result: Promise<PreviewSaveResult>, item: Track, source: AbortSignal) {
  const library = settings.library;
  try {
    const saved = await result;
    if (lifetime.aborted || source.aborted || library !== settings.library) return;
    if (saved.status === 'saved') window.dispatchEvent(new PreviewSaved(item));
    if (saved.status === 'failed') {
      toast(
        [
          t('试听原件未保存', 'Could not save the original during playback'),
          trackName(item) || item.id,
          errorWithId(saved),
        ].join(' · '),
      );
    }
  } catch (error) {
    if (lifetime.aborted || source.aborted || library !== settings.library) return;
    toast(
      errorText(error, t('无法确认试听原件是否已保存 · ', 'Could not confirm whether the original was saved · ')),
    );
  }
}

// 宿主与内嵌页面有各自的 Error 构造函数，跨窗口的异常按标准名称辨识。
function named(error: unknown, name: string) {
  return error && typeof error === 'object' && 'name' in error && error.name === name;
}

function describe(error: unknown) {
  if (error instanceof Error) return errorText(error);
  if (error && typeof error === 'object' && ('error' in error || 'error_code' in error)) {
    return errorWithId(error as ErrorRecord);
  }
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string')
    return error.message;
  return t(
    '无法读取试听音频，请重新试听或刷新来源',
    'Cannot read this audio. Try playing it again or refresh the source.',
  );
}

function invalidSession() {
  return new Error(
    t(
      '试听实现与声明的能力不一致，请核对工作台版本',
      'Missing advertised playback controls. Check the workbench version.',
    ),
  );
}

function checkSession(session: PreviewSession, save: boolean) {
  const { seek, rate, region, device } = capabilities.preview;
  const required = ['snapshot', 'subscribe', 'play', 'pause', 'stop', 'release', 'setVolume'] as const;
  if (
    !session ||
    required.some((key) => typeof session[key] !== 'function') ||
    (seek && typeof session.seek !== 'function') ||
    (rate && typeof session.setRate !== 'function') ||
    (region && seek && typeof session.setRegion !== 'function') ||
    (device && typeof session.setDevice !== 'function') ||
    (save && typeof session.saved?.then !== 'function')
  )
    throw invalidSession();
}

/** 面板保存交互状态，正在使用的播放会话独占音频资源。只有明确播放才创建会话。 */
export class PreviewController {
  region?: Region;
  private read?: AbortController;
  private session?: PreviewSession;
  private unsubscribe?: () => void;
  private phase: PreviewState['phase'] = 'idle';
  private issue?: PreviewState['error'];
  private failure?: ErrorRecord;
  private starting = false;
  private blocked = false;
  private action = 0;

  constructor(private readonly callbacks: Callbacks) {}

  get signal() {
    return this.read?.signal;
  }

  snapshot(): PreviewState {
    if (this.failure) return { ...idle, phase: 'failed', error: this.failure };
    const state = this.session?.snapshot() ?? idle;
    if (this.blocked) return { ...state, phase: 'blocked' };
    if (this.starting && state.phase !== 'playing') return { ...state, phase: 'loading' };
    return state;
  }

  private changed(session: PreviewSession) {
    if (session !== this.session) return;
    const state = session.snapshot();
    const changed = this.phase !== state.phase;
    this.phase = state.phase;
    if (state.phase === 'failed') return this.fail(state.error);
    if (this.read && (state.phase === 'playing' || state.phase === 'ended'))
      finishPreview(this.read.signal, 'success');
    if (state.error && state.error !== this.issue) this.callbacks.error(describe(state.error));
    this.issue = state.error;
    if (state.phase !== 'loading') this.starting = false;
    this.callbacks.update();
    if (changed && state.phase === 'ended' && session === this.session) this.callbacks.ended();
  }

  private fail(error: unknown) {
    if (this.read) finishPreview(this.read.signal, 'failed');
    this.unload();
    // 主动停止已撤去订阅并使 action 失效。保留当前请求的最终错误，便于查看和手动重试。
    if (!lifetime.aborted)
      this.failure = {
        get error() {
          return describe(error);
        },
      };
    this.callbacks.update();
  }

  async toggle(item: Track, options: Options) {
    const { phase } = this.snapshot();
    const action = ++this.action;
    if (phase === 'loading') {
      this.unload('user');
      return this.callbacks.update();
    }
    let session = this.session;
    try {
      if (session && phase === 'playing') {
        session.pause();
        return;
      }
      this.failure = undefined;
      this.blocked = false;
      this.starting = true;
      if (!session) {
        const { id, stamp, scope, source, preferred } = item;
        if (!stamp)
          throw new Error(t('缺少来源凭据，请重新选择声音', 'Missing source stamp. Select the sound again.'));
        // 旧版重试不能再提交一次显式入库。新版只保留重试实际取得的完整原件。
        const request = originalRequest(item, settings.save_preview && (phase !== 'failed' || has('retainWem')));
        const save = request.save || !!request.retain_wem;
        this.read = new AbortController();
        session = openPreview({ id, stamp, scope, source, preferred }, request, this.read.signal);
        this.session = session;
        if (save && session?.saved)
          void reportSave(session.saved, { ...item, events: undefined }, listingSignal());
        checkSession(session, save);
        session.setVolume(options.volume, options.muted);
        if (capabilities.preview.rate) session.setRate?.(settings.speed);
        session.setLoop?.(options.loop);
        const active = session;
        const unsubscribe = session.subscribe(() => this.changed(active));
        if (typeof unsubscribe !== 'function') throw invalidSession();
        if (this.action !== action) return unsubscribe();
        this.unsubscribe = unsubscribe;
        const connecting = capabilities.preview.device && connectOutput(session);
        if (connecting) {
          this.callbacks.update();
          await connecting;
          if (this.action !== action) return;
        }
      }
      // 无需切换设备时，在同一次点击里调用 play，允许适配器同步启用音频。
      const started = session.play();
      this.callbacks.update();
      if (started) await started;
      if (this.action === action) this.changed(session);
    } catch (error) {
      if (this.action !== action) return;
      if (named(error, 'NotAllowedError')) {
        this.blocked = true;
        this.starting = false;
        this.callbacks.update();
      } else this.fail(error);
    }
  }

  setRegion(region: Region | undefined, loop: boolean) {
    this.region = region;
    this.session?.setLoop?.(loop && region?.end == null);
    if (capabilities.preview.seek && capabilities.preview.region) {
      this.session?.setRegion?.(region?.end == null ? undefined : { start: region.start, end: region.end });
    }
  }

  seek(position: number) {
    if (!this.session || !capabilities.preview.seek) return;
    if (this.region?.end != null && (position < this.region.start || position >= this.region.end)) {
      this.setRegion(undefined, false);
    }
    this.session.seek?.(position);
    this.callbacks.update();
  }

  setVolume(value: number, muted: boolean) {
    this.session?.setVolume(value, muted);
  }

  setRate(multiplier: number) {
    if (capabilities.preview.rate) this.session?.setRate?.(multiplier);
  }

  unload(reason: UnloadReason = 'playback') {
    const session = this.session;
    this.action++;
    this.session = undefined;
    this.phase = 'idle';
    this.failure = this.issue = this.region = undefined;
    this.starting = this.blocked = false;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (this.read) {
      cancelRead(this.read, reason);
      finishPreview(this.read.signal, 'cancelled');
      this.read = undefined;
    }
    if (session) {
      disconnectOutput(session);
      // 声明不完整的接入也需尽量回收，清理时不能再因缺失方法掩盖原契约错误。
      try {
        if (typeof session.stop === 'function') session.stop();
      } finally {
        if (typeof session.release === 'function') session.release();
      }
    }
  }
}
