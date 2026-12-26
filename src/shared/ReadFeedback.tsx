import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { t, useLanguage } from './i18n';
import { memoryOnly, onCacheChange, readMeter } from './read-progress';
import { has } from './runtime';
import './read-feedback.css';

// 名单、缓存等步骤可能在同一帧完成。只合并显示文案，进度、取消和结果交接不等待。
export function useDisplayStage<T extends string>(stage: T, delay = 200) {
  const [visible, setVisible] = useState(stage);
  useEffect(() => {
    if (visible === stage) return;
    const timer = window.setTimeout(() => setVisible(stage), delay);
    return () => clearTimeout(timer);
  }, [stage, visible, delay]);
  return visible;
}

function Transition({ children, slide }: { children: ReactNode; slide?: boolean }) {
  const present = useIsPresent();
  const shift = slide ? 5 : 0;
  return (
    <motion.span
      aria-hidden={!present}
      initial={{ opacity: 0, y: shift }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -shift }}
      transition={{ duration: slide ? 0.18 : 0.15, ease: 'easeOut' }}
    >
      {children}
    </motion.span>
  );
}

// 只在阶段变化时交叠淡换。计时、字节和速度沿用原节点，不逐个采样重播动画。
export function ProgressText({
  phase,
  children,
  slide,
}: {
  phase?: string;
  children: ReactNode;
  slide?: boolean;
}) {
  const reduced = useReducedMotion();
  if (reduced) return phase ? <span>{children}</span> : null;
  return (
    <AnimatePresence initial={false}>
      {phase && (
        <Transition key={phase} slide={slide}>
          {children}
        </Transition>
      )}
    </AnimatePresence>
  );
}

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

function speedLabel(bytesPerSecond: number) {
  if (bytesPerSecond < 1000) return '<1 KB/s';
  return Math.round(bytesPerSecond / 1000) + ' KB/s';
}

// 头像进度按整批汇报，不能拿最后一张头像的等待或缓存状态代表整批。
export function ReadRate({ signal }: { signal: AbortSignal }) {
  const meter = readMeter(signal);
  const speed = useSyncExternalStore(meter.subscribe, meter.rate);
  return <span className="read-rate">{!signal.aborted && speed != null && speedLabel(speed)}</span>;
}

function useReadFeedback(signal: AbortSignal, grouped: boolean) {
  useLanguage();
  const meter = readMeter(signal);
  const data = useSyncExternalStore(meter.subscribe, meter.read);
  const speed = useSyncExternalStore(meter.subscribe, meter.rate);
  const active = speed != null && data?.phase !== 'retrying' ? 'reading' : (data?.phase ?? 'reading');
  const settled = useDisplayStage(active, 320);
  if (signal.aborted || (!data && !grouped)) return null;
  const { role, attempt, max_attempts, completed, total } = data ?? {};
  const bytes = data?.bytes ?? meter.received;
  const phase = active === 'retrying' || active === settled ? active : 'reading';
  const retry = phase === 'retrying';
  const stage = {
    retrying: t('正在重试', 'Retrying'),
    cached: t('缓存命中', 'From cache'),
    waiting: t('正在等待响应', 'Waiting for a response'),
    processing: t('正在处理', 'Processing'),
    reading: t('正在读取', 'Reading'),
  }[phase];
  const short = phase === 'waiting' ? t('等待响应', 'Waiting') : stage;
  const rate = !retry && speed != null ? speedLabel(speed) : '';
  const retries = retry && attempt && [attempt, max_attempts].filter(Boolean).join('/');
  const count = total && completed != null && completed <= total && completed + '/' + total;
  const size = bytes > 0 ? byteLabel(bytes) : '';
  const title = [role, stage, retries, count, size, rate].filter(Boolean).join(' · ');
  const label = [!grouped && role, short, retries].filter(Boolean).join(' · ');
  const compactStage = retry && attempt ? t('重试 ', 'Retry ') + attempt : short;
  return { phase, compactStage, label, count, size, rate, title };
}

type FeedbackProps = { signal: AbortSignal; compact?: boolean; grouped?: boolean; fallback?: string };

export function ReadFeedback({ signal, compact, grouped = false, fallback }: FeedbackProps) {
  const feedback = useReadFeedback(signal, grouped);
  if (!has('readProgress')) return fallback ?? null;
  const text = feedback ? feedback.rate || feedback.compactStage : fallback;
  return (
    <span className="read-feedback" data-compact={compact || undefined} title={feedback?.title}>
      {compact ? (
        <span>{text}</span>
      ) : (
        <span className="read-metrics">
          <span className="read-label">
            <ProgressText phase={feedback?.phase ?? fallback}>{feedback?.label ?? fallback}</ProgressText>
          </span>
          <span className="read-count">{feedback?.count || ''}</span>
          <span className="read-size">{feedback?.size}</span>
          <span className="read-rate">{feedback?.rate}</span>
        </span>
      )}
    </span>
  );
}
