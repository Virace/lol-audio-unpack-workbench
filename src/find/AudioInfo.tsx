import { useCallback, useSyncExternalStore } from 'react';
import { subscribeInfo } from './parameters';
import { t, useLanguage } from '../shared/i18n';
import { errorWithId } from '../shared/http';
import type { Track } from '../shared/track-types';
import { has } from '../shared/runtime';

function useAudioInfo(track: Track) {
  const subscribe = useCallback((changed: () => void) => subscribeInfo(track, changed), [track]);
  return useSyncExternalStore(subscribe, () => track.info);
}

function duration(seconds: number) {
  if (seconds < 60) return seconds.toFixed(2) + t(' 秒', ' s');
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export function TrackDuration({ track }: { track: Track }) {
  useLanguage();
  const info = useAudioInfo(track);
  return (
    <span
      data-duration=""
      title={info && ('error' in info ? errorWithId(info) : info.duration.toFixed(2) + t(' 秒', ' s'))}
    >
      {!info && has('parameters') && track.stamp
        ? '…'
        : !info || 'error' in info
          ? t('时长未知', 'Unknown')
          : duration(info.duration)}
    </span>
  );
}

export function TrackSpecs({ track }: { track: Track }) {
  useLanguage();
  const info = useAudioInfo(track);
  const label = !info
    ? has('parameters') && track.stamp
      ? ''
      : t('参数暂不可用', 'Audio details unavailable')
    : 'error' in info
      ? t('参数暂不可用', 'Audio details unavailable')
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
        info && 'error' in info
          ? errorWithId(info)
          : info?.format
            ? t(
                '这里显示解码器的默认输出格式，试听和导出格式可能不同。',
                'This is the default decoder format. Preview and export formats may differ.',
              )
            : ''
      }
    >
      {label}
    </div>
  );
}
