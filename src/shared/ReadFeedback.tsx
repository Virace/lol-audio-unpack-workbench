import { useSyncExternalStore } from 'react';
import { t, useLanguage } from './i18n';
import { memoryOnly, onCacheChange, readMeter } from './read-progress';

export function CacheNotice() {
  useLanguage();
  const volatile = useSyncExternalStore(onCacheChange, memoryOnly);
  if (!volatile) return null;
  return (
    <small role="status">
      {t('站点缓存不可用，本次使用内存。', 'Site cache unavailable. Using memory for this session.')}
    </small>
  );
}

export function byteLabel(total: number) {
  if (total < 1024) return total + ' B';
  if (total < 1024 * 1024) return (total / 1024).toFixed(1) + ' KiB';
  return (total / (1024 * 1024)).toFixed(2) + ' MiB';
}

export function ReadFeedback({ signal, compact }: { signal: AbortSignal; compact?: boolean }) {
  useLanguage();
  const meter = readMeter(signal);
  const data = useSyncExternalStore(meter.subscribe, meter.read);
  if (!data || signal.aborted) return null;
  const { bytes, phase, role, speed, attempt, max_attempts, completed, total } = data;
  const retry = phase === 'retrying';
  const stage = {
    retrying: t('正在重试', 'Retrying'),
    cached: t('缓存命中', 'From cache'),
    waiting: t('正在等待响应', 'Waiting for a response'),
    processing: t('正在处理', 'Processing'),
    reading: t('正在读取', 'Reading'),
  }[phase];
  const amount = bytes > 0 && byteLabel(bytes);
  const rate = speed && byteLabel(speed) + '/s';
  const title = [
    role,
    stage,
    retry && attempt && [attempt, max_attempts].filter(Boolean).join('/'),
    total && completed != null && completed <= total && completed + '/' + total,
    amount,
    rate,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="read-feedback" title={title}>
      {compact ? (retry ? stage + (attempt ? ' ' + attempt : '') : rate || amount || stage) : title}
    </span>
  );
}
