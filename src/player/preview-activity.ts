import { useSyncExternalStore } from 'react';
import type { PreviewState } from '../../contract/v1/playback';
import type { Track } from '../shared/track-types';
import { t } from '../shared/i18n';

// 试听保存成功时带回原位置，只清掉这一条的旧错误。其他入库通知不带位置。
export class PreviewSaved extends Event {
  constructor(readonly item: Track) {
    super('library-changed');
  }
}

export function playControl(phase: PreviewState['phase'], row = false) {
  if (phase === 'loading') return { state: phase, icon: 'stop', label: t('取消加载', 'Cancel loading') } as const;
  if (phase === 'failed')
    return { state: phase, icon: 'refresh', label: t('重试试听', 'Retry playback') } as const;
  if (phase === 'playing') return { state: phase, icon: 'pause', label: t('暂停', 'Pause') } as const;
  return { state: 'ready', icon: 'play', label: t(row ? '试听' : '播放', 'Play') } as const;
}

// 列表只关心加载和失败。播放时钟和波形更新不触发参数队列或其他声音行刷新。
type Phase = 'loading' | 'failed';
let active: { key: string; phase: Phase } | undefined;
const listeners = new Set<() => void>();

export function publishPreview(key?: string, phase?: PreviewState['phase']) {
  const next = key && (phase === 'loading' || phase === 'failed') ? { key, phase } : undefined;
  if (next?.key === active?.key && next?.phase === active?.phase) return;
  active = next;
  for (const notify of listeners) notify();
}

export function subscribePreview(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export const loadingTrack = () => (active?.phase === 'loading' ? active.key : undefined);
export const usePreviewActivity = (key?: string) =>
  useSyncExternalStore(subscribePreview, () => (active?.key === key ? active?.phase : undefined));
