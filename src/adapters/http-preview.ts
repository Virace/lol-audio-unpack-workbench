import type { CallContext, Operations } from '../../contract/v1/index';
import type {
  PreviewInput,
  PreviewRegion,
  PreviewSaveResult,
  PreviewSession,
  PreviewState,
} from '../../contract/v1/playback';
import { post } from './transport';
import { capabilities, lifetime, context } from '../shared/runtime';
import { online, onReconnect, ServiceDisconnected } from '../shared/http';
import { t } from '../shared/i18n';

type Input<K extends keyof Operations> = Operations[K]['input'];
const operations = {
  // 仅本机音频适配器使用。这几项不属于基础后端的独立操作。
  preview: (data: Input<'preview'>, signal?: AbortSignal) => post('preview', data, context(signal)),
  waveform: (data: Input<'waveform'>, signal?: AbortSignal) => post('waveform', data, context(signal)),
  previewSave: (data: Input<'preview-save'>, signal?: AbortSignal) => post('preview-save', data, context(signal)),
  release: (data: Input<'release'>) =>
    post('release', data, { ...context(), signal: new AbortController().signal }),
};

function waitForConnection() {
  return new Promise<void>((resolve, reject) => {
    const close = () => reject(lifetime.reason);
    lifetime.addEventListener('abort', close, { once: true });
    onReconnect(lifetime, () => {
      lifetime.removeEventListener('abort', close);
      resolve();
    });
  });
}

// 保存在 GET 开始后才可能入队。已受理的保存独立于播放器，切条后仍能取得它的终态。
async function watchSave(key: string, stopped: AbortSignal): Promise<PreviewSaveResult> {
  let disconnected = false;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    lifetime.throwIfAborted();
    if (!online) {
      disconnected = true;
      await waitForConnection();
    }
    let result;
    try {
      result = await operations.previewSave({ key });
    } catch (error) {
      if (!(error instanceof ServiceDisconnected)) throw error;
      disconnected = true;
      continue;
    }
    // 服务重启会丢失内存回执。只能补读原 key，不能重新试听或假定已经入库。
    if (disconnected && (result.status === 'skipped' || (result.status === 'waiting' && stopped.aborted))) {
      throw new Error(
        t('重连后未找到保存结果，请核对媒体库', 'No save receipt after reconnecting. Check the library.'),
      );
    }
    if (result.status === 'failed') return result;
    if (result.status === 'saved' || result.status === 'skipped') return { status: result.status };
    if (result.status !== 'waiting' && result.status !== 'saving') {
      throw new Error(t('未知的试听保存状态', 'Unknown preview save status.'));
    }
  }
}

/** 原生播放、Range 和凭据只存在于本机适配器。每次切条使用新的媒体元素，隔离迟到的事件。 */
class HttpPreview implements PreviewSession {
  private readonly audio = new Audio();
  private readonly listeners = new Set<() => void>();
  private readonly events = new AbortController();
  private key?: string;
  private reading = false;
  private again = false;
  private waitingForConnection = false;
  private region?: PreviewRegion;
  private regionTimer?: number;
  private phase: PreviewState['phase'] = 'idle';
  private waveform?: Pick<PreviewState, 'peaks' | 'duration' | 'channels' | 'rate'>;
  private issue?: PreviewState['error'];
  private saveResult?: (result: PreviewSaveResult | Promise<PreviewSaveResult>) => void;
  readonly saved?: Promise<PreviewSaveResult>;

  constructor(
    private readonly input: PreviewInput,
    signal: CallContext['signal'],
  ) {
    if (input.save || input.retain_wem) this.saved = new Promise((resolve) => (this.saveResult = resolve));
    const { audio } = this;
    const options = { signal: this.events.signal };
    const release = () => this.release();
    signal.addEventListener('abort', release, { once: true });
    this.events.signal.addEventListener('abort', () => signal.removeEventListener('abort', release), {
      once: true,
    });
    audio.addEventListener(
      'playing',
      () => {
        if (!audio.paused && !audio.ended) this.change('playing');
      },
      options,
    );
    audio.addEventListener(
      'pause',
      () => {
        if (audio.paused && !audio.ended && this.phase === 'playing') this.change('paused');
      },
      options,
    );
    audio.addEventListener(
      'ended',
      () => {
        if (audio.ended && this.key) this.change('ended');
      },
      options,
    );
    for (const name of ['seeked', 'ratechange']) {
      audio.addEventListener(name, () => this.change(this.phase), options);
    }
    audio.addEventListener(
      'loadedmetadata',
      () => {
        this.observeSave();
        this.change(this.phase);
      },
      options,
    );
    if (capabilities.preview.waveform) {
      for (const name of ['loadedmetadata', 'progress', 'suspend']) {
        audio.addEventListener(name, () => void this.refreshWave(), options);
      }
    }
    audio.addEventListener('error', () => void this.failed(), options);
    if (signal.aborted) this.release();
  }

  snapshot(): PreviewState {
    const { currentTime, duration } = this.audio;
    return {
      phase: this.phase,
      position: currentTime,
      duration: Number.isFinite(duration) ? duration : null,
      ...this.waveform,
      error: this.issue,
    };
  }

  subscribe(notify: () => void) {
    this.listeners.add(notify);
    return () => this.listeners.delete(notify);
  }

  private change(phase: PreviewState['phase'], error?: PreviewState['error']) {
    this.phase = phase;
    this.issue = error;
    this.scheduleRegion();
    for (const notify of this.listeners) notify();
  }

  private observeSave() {
    if (this.saveResult) {
      this.saveResult(this.key ? watchSave(this.key, this.events.signal) : { status: 'skipped' });
      this.saveResult = undefined;
    }
  }

  private async register() {
    const {
      item: { id, stamp, scope, source },
      save,
      retain_wem,
    } = this.input;
    // 注册请求已发出时须接住回执。中止 fetch 会失去 key，无法释放服务端刚分配的凭据。
    const key = await operations.preview({ id, stamp, scope, source, save, ...(retain_wem && { retain_wem }) });
    if (this.events.signal.aborted) {
      void operations.release({ key }).catch(() => {});
      return;
    }
    this.key = key;
    this.audio.src = '/preview/' + encodeURIComponent(key);
  }

  async play() {
    if (this.events.signal.aborted || this.phase === 'loading' || this.phase === 'playing') return;
    this.change('loading');
    if (!this.key) await this.register();
    if (!this.key) return;
    const { audio, region } = this;
    if (region && (audio.currentTime >= region.end || audio.currentTime < region.start)) {
      audio.currentTime = region.start;
    } else if (audio.ended) audio.currentTime = 0;
    audio.playbackRate = audio.defaultPlaybackRate;
    try {
      await audio.play();
    } catch (error) {
      // 流读取失败由 error 事件查询业务原因。浏览器需要手势时保留现有凭据等待手动播放。
      if (this.events.signal.aborted || audio.error) return;
      if (error instanceof Error && error.name === 'NotAllowedError') this.change('blocked');
      else throw error;
    }
  }

  pause() {
    this.audio.pause();
    this.change('paused');
  }

  setVolume(value: number, muted: boolean) {
    this.audio.muted = muted;
    this.audio.volume = value;
  }

  setRate(multiplier: number) {
    this.audio.defaultPlaybackRate = this.audio.playbackRate = multiplier;
  }

  setLoop(enabled: boolean) {
    this.audio.loop = enabled;
  }

  async setDevice(id: string) {
    if ((this.audio.sinkId || '') !== id) await this.audio.setSinkId(id);
  }

  seek(position: number) {
    this.audio.currentTime = position;
    this.scheduleRegion();
  }

  setRegion(region?: PreviewRegion) {
    this.region = region;
    this.scheduleRegion();
  }

  // 媒体时钟因缓冲、暂停和变速偏离墙钟，预计到达终点后还要核对一次。
  private scheduleRegion() {
    clearTimeout(this.regionTimer);
    const { audio, region } = this;
    if (!region || this.phase !== 'playing' || audio.paused || audio.seeking) return;
    const remaining = region.end - audio.currentTime;
    if (remaining <= 0) {
      audio.currentTime = region.start;
      return;
    }
    this.regionTimer = window.setTimeout(
      () => this.scheduleRegion(),
      Math.max(8, (1000 * remaining) / audio.playbackRate),
    );
  }

  // 进度事件密集时仅保留一个在途请求和一次刷新，旧响应不覆盖新会话。
  private async refreshWave() {
    const key = this.key;
    if (!key || this.waitingForConnection) return;
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    try {
      const wave = await operations.waveform({ key }, this.events.signal);
      if (this.key !== key || !wave?.duration) return;
      const high = Math.max(1, ...wave.peaks);
      this.waveform = {
        duration: wave.duration,
        channels: wave.channels,
        rate: wave.rate,
        peaks: wave.peaks.map((peak) => peak / high),
      };
      this.change(this.phase);
    } catch (error) {
      if (this.key !== key || this.events.signal.aborted) return;
      if (error instanceof ServiceDisconnected && !online) {
        this.waitingForConnection = true;
        onReconnect(this.events.signal, () => {
          this.waitingForConnection = false;
          void this.refreshWave();
        });
      } else if (error instanceof Error) this.change(this.phase, error);
    } finally {
      this.reading = false;
      if (this.again) {
        this.again = false;
        void this.refreshWave();
      }
    }
  }

  private async failed() {
    const key = this.key;
    if (!key) return;
    if (!capabilities.preview.waveform) return this.change('failed');
    let issue: PreviewState['error'];
    try {
      const info = await operations.waveform({ key }, this.events.signal);
      if (info?.error) issue = info;
    } catch (error) {
      if (error instanceof Error) issue = error;
    }
    if (this.key === key) this.change('failed', issue);
  }

  stop() {
    if (this.events.signal.aborted) return;
    this.events.abort();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.observeSave();
    if (this.key) {
      const key = this.key;
      this.key = undefined;
      void operations.release({ key }).catch(() => {});
    }
    this.waveform = undefined;
    this.region = undefined;
    this.change('stopped');
  }

  release() {
    this.stop();
    this.listeners.clear();
  }
}

export function httpPreview(input: PreviewInput, context: CallContext): PreviewSession {
  return new HttpPreview(input, context.signal);
}
