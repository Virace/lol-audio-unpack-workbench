import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { audioInfo, retryParameters, subscribeInfo, type watchParameters } from './parameters';
import { t, useLanguage, useTextRevision } from '../shared/i18n';
import { errorWithId, localizedError, useOnline } from '../shared/http';
import { Icon } from '../shared/Icon';
import { ReadFeedback } from '../shared/ReadFeedback';
import { readMeter } from '../shared/read-progress';
import type { Track } from '../shared/track-types';
import { has } from '../shared/runtime';
import './parameters.css';

function useAudioInfo(track: Track) {
  const subscribe = useCallback((changed: () => void) => subscribeInfo(track, changed), [track]);
  return useSyncExternalStore(subscribe, () => audioInfo(track));
}

function duration(seconds: number) {
  if (seconds < 60) return seconds.toFixed(2) + t(' 秒', ' s');
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function Retry({ track, reason, row }: { track: Track; reason: string; row?: boolean }) {
  const online = useOnline();
  const label = t('重试读取音频参数', 'Retry reading audio details');
  return (
    <button
      type="button"
      className={row ? 'parameter-retry' : 'btn btn-sec btn-xs'}
      data-duration={row ? '' : undefined}
      data-tip={row ? reason : undefined}
      aria-label={[label, track.id, reason].join(' · ')}
      disabled={!online}
      onClick={(event) => {
        event.stopPropagation();
        retryParameters(track);
      }}
    >
      <Icon name="refresh" size={12} />
      {row ? t('重试', 'Retry') : label}
    </button>
  );
}

function ParameterStage({ signal }: { signal: AbortSignal }) {
  const meter = readMeter(signal);
  // 列宽只够一个阶段，字节与速度留在右栏。同阶段的进度包不触发各个事件行重绘。
  const label = useSyncExternalStore(meter.subscribe, () => {
    const status = meter.read();
    if (status?.phase === 'retrying') return t('重试', 'Retry') + (status.attempt ? ' ' + status.attempt : '');
    if (status?.phase === 'waiting') return t('等待响应', 'Waiting');
    if (status?.phase === 'processing') return t('处理中', 'Working');
    if (status?.phase === 'cached') return t('缓存命中', 'Cached');
    return t('读取中', 'Reading');
  });
  return (
    <span key={label} title={label}>
      {label}
    </span>
  );
}

function retentionMessage(info: Track['info']) {
  const receipt = info?.retention;
  if (receipt?.status === 'failed')
    return (
      t('读取参数时未能保存原件 · ', 'Could not save the original while reading details · ') + errorWithId(receipt)
    );
  return receipt?.status === 'saved' ? t('读取参数时已保存原件', 'Original saved while reading details') : '';
}

export function TrackDuration({ track }: { track: Track }) {
  useLanguage();
  const info = useAudioInfo(track);
  const probe = has('parameters') && !!track.stamp;
  if (info && 'pending' in info)
    return (
      <span data-duration="" aria-busy="true">
        {info.signal ? <ParameterStage signal={info.signal} /> : t('已排队', 'Queued')}
      </span>
    );
  if (probe && info && 'error' in info) return <Retry track={track} reason={errorWithId(info)} row />;
  return (
    <span
      data-duration=""
      data-retention={info?.retention?.status}
      title={
        info &&
        ('error' in info
          ? errorWithId(info)
          : [info.duration.toFixed(2) + t(' 秒', ' s'), retentionMessage(info)].filter(Boolean).join(' · '))
      }
    >
      {!info && probe ? '…' : !info || 'error' in info ? t('时长未知', 'Unknown') : duration(info.duration)}
    </span>
  );
}

export function TrackSpecs({ track }: { track: Track }) {
  useLanguage();
  const info = useAudioInfo(track);
  const pending = info && 'pending' in info;
  const title = pending
    ? info.signal
      ? t('正在读取音频参数', 'Reading audio details')
      : t('音频参数 · 等待重试', 'Audio details · Waiting to retry')
    : t('音频参数', 'Audio details');
  return (
    <div className="kv">
      <div className="kv-k" role="status">
        {title}
      </div>
      {pending ? (
        <div id="specs" className="parameter-progress">
          {info.signal && <ReadFeedback signal={info.signal} />}
        </div>
      ) : (
        <SpecsResult track={track} info={info} />
      )}
    </div>
  );
}

function SpecsResult({ track, info }: { track: Track; info: Track['info'] }) {
  if (info && 'error' in info) {
    const reason = errorWithId(info);
    return (
      <div id="specs" className="parameter-issue">
        <span>{reason}</span>
        {has('parameters') && track.stamp && <Retry track={track} reason={reason} />}
      </div>
    );
  }
  const label = !info
    ? has('parameters') && track.stamp
      ? ''
      : t('参数暂不可用', 'Audio details unavailable')
    : [
        info.duration.toFixed(2) + t(' 秒', ' s'),
        info.channels + t(' 声道', info.channels === 1 ? ' channel' : ' channels'),
        info.rate + ' Hz',
        info.format,
      ]
        .filter(Boolean)
        .join(' · ');
  return (
    <div
      className="mono"
      id="specs"
      title={
        info?.format
          ? t(
              '这里显示解码器的默认输出格式，试听和导出格式可能不同。',
              'This is the default decoder format. Preview and export formats may differ.',
            )
          : ''
      }
    >
      {label}
      {retentionMessage(info) && (
        <div role="status" className={info?.retention?.status === 'failed' ? 'error' : 'muted'}>
          {retentionMessage(info)}
        </div>
      )}
    </div>
  );
}

export function ParameterNotice({ parameters }: { parameters: ReturnType<typeof watchParameters> }) {
  const revision = useTextRevision();
  const online = useOnline();
  const report = useSyncExternalStore(parameters.subscribe, parameters.snapshot);
  const issues = report?.issues;
  const reasons = useMemo(() => {
    const counts = new Map<string, number>();
    for (const issue of issues ?? []) {
      const message = localizedError(issue) || t('无法读取音频参数', 'Could not read audio details');
      counts.set(message, (counts.get(message) ?? 0) + 1);
    }
    return [...counts];
  }, [issues, revision]);
  if (!report || !issues) return null;
  const { available, retrying } = report;
  const retryCount = t(`重试 ${available} 条`, `Retry ${available}`);
  const retryLabel = t(
    '重试读取当前试听和可见声音的参数',
    'Retry audio details for the current and visible sounds',
  );
  return createPortal(
    <div className="parameter-notice">
      <details>
        <summary>
          <span role="status">
            {t(
              `${issues.length} 条声音的参数读取失败`,
              `Could not read details for ${issues.length} ${issues.length === 1 ? 'sound' : 'sounds'}`,
            )}
          </span>
        </summary>
        {reasons.map(([reason, count]) => (
          <div key={reason}>
            {count > 1 && t(`${count} 条 · `, `${count} sounds · `)}
            {reason}
          </div>
        ))}
      </details>
      <button
        type="button"
        className="btn btn-sec btn-xs"
        disabled={!online || !available}
        data-tip={retryLabel}
        aria-label={available ? retryCount + ' · ' + retryLabel : undefined}
        onClick={() => parameters.retry()}
      >
        {available ? (
          retryCount
        ) : retrying ? (
          <span className="loading-label">
            <Icon name="spinner" size={13} />
            {t('正在重试', 'Retrying')}
          </span>
        ) : (
          t('重试可见项', 'Retry visible')
        )}
      </button>
    </div>,
    document.getElementById('warning')!,
  );
}
