import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { t, useLanguage } from './i18n';
import { memoryOnly, onCacheChange, readMeter } from './read-progress';
import { has } from './runtime';
import './read-feedback.css';

const stageDelay = 200;

// 名单、缓存等步骤可能在同一帧完成。只合并显示文案，进度、取消和结果交接不等待。
export function useDisplayStage<T extends string>(stage: T, delay = stageDelay) {
  const [visible, setVisible] = useState(stage);
  useEffect(() => {
    if (visible === stage) return;
    const timer = window.setTimeout(() => setVisible(stage), delay);
    return () => clearTimeout(timer);
  }, [stage, visible, delay]);
  return visible;
}

function StageText({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.span
      aria-hidden={!present}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12, ease: 'linear' }}
    >
      {children}
    </motion.span>
  );
}

// 新旧文字在同一位置交接，退出的文字不再播报。数字变化不触发切换。
export function ProgressText({ phase, children }: { phase: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  if (reduced) return <span>{children}</span>;
  return (
    <AnimatePresence initial={false}>
      <StageText key={phase}>{children}</StageText>
    </AnimatePresence>
  );
}

export function CacheNotice() {
  useLanguage();
  const volatile = useSyncExternalStore(onCacheChange, memoryOnly);
  if (!volatile) return null;
  return (
    <small role="status">{t('站点缓存不可用，本次使用内存。', 'Site cache unavailable. Using memory.')}</small>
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
  if (signal.aborted || speed == null) return null;
  return <span className="read-rate">{speedLabel(speed)}</span>;
}

// 同一操作的请求交接可能短暂没有回报。只合并居中提示的阶段变化，计数跟随所属阶段。
function centeredRead(signal: AbortSignal) {
  const meter = readMeter(signal);
  let visible = meter.read();
  return {
    read: () => visible,
    subscribe(notify: () => void) {
      let timer: number | undefined;
      function publish() {
        clearTimeout(timer);
        timer = undefined;
        visible = meter.read();
        notify();
      }
      function update() {
        const phase = meter.read()?.phase;
        if (signal.aborted || !visible || visible.phase === phase || phase === 'retrying') publish();
        else timer ??= window.setTimeout(publish, stageDelay);
      }
      const unsubscribe = meter.subscribe(update);
      update();
      return () => {
        clearTimeout(timer);
        unsubscribe();
      };
    },
  };
}

function useReadFeedback(signal: AbortSignal, compact: boolean, grouped: boolean) {
  useLanguage();
  const meter = readMeter(signal);
  const display = useMemo(() => (grouped ? centeredRead(signal) : meter), [grouped, meter, signal]);
  const data = useSyncExternalStore(display.subscribe, display.read);
  const speed = useSyncExternalStore(meter.subscribe, meter.rate);
  if (signal.aborted || !data) return;
  const { phase, role, attempt, max_attempts, completed, total, bytes } = data;
  const retry = phase === 'retrying';
  const stage = {
    retrying: compact ? t('重试', 'Retry') : t('正在重试', 'Retrying'),
    cached: t('缓存命中', 'From cache'),
    waiting: compact ? t('等待响应', 'Waiting') : t('等待响应', 'Waiting for response'),
    processing: t('正在处理', 'Processing'),
    reading: t('正在读取', 'Reading'),
  }[phase];
  const retries =
    retry &&
    attempt &&
    [attempt, max_attempts && max_attempts >= attempt && max_attempts].filter(Boolean).join(' / ');
  const count =
    completed == null
      ? ''
      : total && completed <= total
        ? completed + ' / ' + total
        : t(`已处理 ${completed} 项`, `${completed} processed`);
  const size = bytes > 0 ? byteLabel(bytes) : '';
  const rate = speed == null ? '' : speedLabel(speed);
  const label = [!grouped && role, stage, retries].filter(Boolean).join(' · ');
  const title = [label, count, size, rate].filter(Boolean).join(' · ');
  return { phase, label, count, size, rate, title };
}

type FeedbackProps = {
  signal: AbortSignal;
  layout?: 'center' | 'caption' | 'compact' | 'inline';
  fallback?: string;
  // 交付已标明读取或重试时，不重复阶段。保留真实的传输量。
  delivery?: 'reading' | 'retrying';
};

export function ReadFeedback({ signal, layout = 'inline', fallback, delivery }: FeedbackProps) {
  const compact = layout === 'compact' || layout === 'caption';
  const feedback = useReadFeedback(signal, compact, layout === 'center');
  if (!has('readProgress')) return fallback ?? null;
  const redundant = delivery === 'retrying' || (delivery === 'reading' && feedback?.phase === 'reading');
  const phase = !redundant && (feedback?.phase ?? fallback);
  return (
    <span className="read-feedback" data-layout={layout} title={feedback?.title}>
      <span className="read-line">
        {phase && (
          <span className="read-label" data-phase={phase} role="status">
            {layout === 'center' ? (
              <span className="progress-stage">
                <ProgressText phase={phase}>{feedback?.label ?? fallback}</ProgressText>
              </span>
            ) : (
              <span key={phase}>{feedback?.label ?? fallback}</span>
            )}
          </span>
        )}
        {feedback && (
          <span className="read-metrics">
            {!compact && feedback.count && <span className="read-count">{feedback.count}</span>}
            {!compact && feedback.size && <span className="read-size">{feedback.size}</span>}
            {delivery !== 'retrying' && feedback.rate && <span className="read-rate">{feedback.rate}</span>}
          </span>
        )}
      </span>
    </span>
  );
}
