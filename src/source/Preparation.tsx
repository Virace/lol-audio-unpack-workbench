import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { t, useLanguage } from '../shared/i18n';
import { localeName } from '../shared/game-locales';
import { displayVersion } from '../shared/manifests';
import { OrbitProgress } from '../shared/OrbitProgress';
import { CacheNotice, ReadFeedback, ReadRate, useDisplayStage } from '../shared/ReadFeedback';
import { cancelRead } from '../shared/read-progress';
import { portraitBatch, type PortraitBatch } from '../shared/portrait-batch';
import { has, lifetime } from '../shared/runtime';
import type { Source } from '../shared/game-source';
import { openSource, type Preparation, type OpenRequest } from './open-source';
import './preparation.css';

const stageLabel = {
  open: () => t('正在打开来源', 'Opening source'),
  roster: () => t('正在准备名单和搜索资料', 'Preparing roster and search'),
  portraits: () => t('正在准备英雄头像', 'Preparing champion portraits'),
  commit: () => t('正在进入工作台', 'Opening workbench'),
};

function BatchMeter({
  batch,
  enter,
  preparing = false,
}: {
  batch: PortraitBatch;
  enter?: () => void;
  preparing?: boolean;
}) {
  useLanguage();
  const state = useSyncExternalStore(batch.subscribe, batch.state);
  const { total, failed, missing, completed, running, front, paused } = state;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!enter || slow) return;
    const timer = window.setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(timer);
  }, [enter, slow]);
  if (completed === total && !preparing) return null;
  const progress = t(`头像 ${completed} / ${total}`, `Portraits ${completed} / ${total}`);
  const error = failed ? t(`${failed} 张加载失败`, `${failed} failed`) : '';
  const note = missing ? t(`${missing} 张暂无图片`, `${missing} unavailable`) : '';
  const pending = paused || (!running && completed < total);
  const status = paused
    ? t('已暂停', 'Paused')
    : pending
      ? t('头像读取未完成', 'Portraits incomplete')
      : t('后台加载头像', 'Loading portraits');
  const issues = [error, note].filter(Boolean).join(' · ');
  const caption = [progress, issues].filter(Boolean).join(' · ');
  return (
    <div className={preparing ? 'portrait-progress' : 'portrait-status'}>
      <div className="portrait-count">
        {!preparing && <strong role="status">{status}</strong>}
        <span title={caption}>{progress}</span>
        {preparing && paused && <span role="status">{status}</span>}
        {preparing && running && !paused && <ReadRate signal={batch.group.signal} />}
      </div>
      <progress className="loading-meter" aria-label={progress} value={completed} max={total} />
      <div className="portrait-issues" title={issues}>
        {issues || (!preparing && running && !paused && <ReadRate signal={batch.group.signal} />)}
      </div>
      <div className="portrait-actions">
        {!preparing && running && !paused && (
          <button type="button" className="btn btn-xs btn-ghost" onClick={batch.pause}>
            {t('暂停', 'Pause')}
          </button>
        )}
        {pending && !running && (!preparing || enter) && (
          <button type="button" className="btn btn-xs btn-sec" onClick={batch.retry}>
            {paused
              ? failed
                ? t('重试并继续', 'Retry & resume')
                : t('继续加载', 'Resume')
              : t('重试失败项', 'Retry failed')}
          </button>
        )}
        {enter && (front || pending || slow) && completed < total && (
          <button type="button" className="btn btn-primary" onClick={enter}>
            {pending ? t('先进入工作台', 'Enter now') : t('先进入，后台继续', 'Enter and continue in background')}
          </button>
        )}
      </div>
    </div>
  );
}

export function PortraitStatus({ source }: { source: Source }) {
  const batch = portraitBatch(source);
  return batch ? <BatchMeter batch={batch} /> : null;
}

type View = Preparation & {
  start: number;
  signal: AbortSignal;
  locale?: string;
  manifest?: OpenRequest['manifest'];
  restoring?: boolean;
  cancel: () => void;
};
export function Preparing({ state }: { state: View }) {
  useLanguage();
  const main = useRef<HTMLDivElement>(null);
  const { stage, signal, manifest, start, canCancel, source, batch, enter } = state;
  const visibleStage = useDisplayStage(stage);
  const locale = source?.locale || state.locale;
  const name = manifest
    ? 'Riot CDN · ' + displayVersion(manifest)
    : state.restoring
      ? 'Riot CDN'
      : source?.label || t('游戏目录', 'Game folder');
  const unavailable = !has('portraits') || (manifest && !manifest.lcu && !source?.metadata_locale);
  const origin = locale ? name + ' · ' + localeName(locale) : name;
  useLayoutEffect(() => {
    main.current?.focus({ preventScroll: true });
    main.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  useLayoutEffect(() => {
    if (canCancel) return;
    const dialog = main.current?.closest('dialog');
    if (!dialog) return;
    const close = dialog.querySelector<HTMLButtonElement>('#close');
    const prevent = (event: Event) => event.preventDefault();
    if (close) close.disabled = true;
    dialog.addEventListener('cancel', prevent, true);
    return () => {
      if (close) close.disabled = false;
      dialog.removeEventListener('cancel', prevent, true);
    };
  }, [canCancel]);
  return (
    <div
      ref={main}
      className="source-preparation"
      data-restoring={state.restoring || undefined}
      data-committing={!canCancel || undefined}
      tabIndex={-1}
      aria-label={stageLabel[stage]()}
    >
      <OrbitProgress
        start={start}
        title={stageLabel[visibleStage]()}
        detail={
          <span className="source-name" title={origin}>
            {origin}
          </span>
        }
      />
      <div className="source-read-status">
        {batch ? (
          <BatchMeter batch={batch} enter={enter} preparing />
        ) : (
          <ReadFeedback signal={signal} layout="center" />
        )}
      </div>
      <button type="button" className="link" onClick={state.cancel} disabled={!canCancel}>
        {t('取消，选择其他来源', 'Cancel and choose another source')}
      </button>
      <div className="source-read-notes">
        {unavailable && (
          <small>
            {t('当前来源没有头像资料，将使用默认图标。', 'Portraits unavailable. Using default icons.')}
          </small>
        )}
        <CacheNotice />
      </div>
    </div>
  );
}

// 表单、配音切换和恢复只管理输入。第一次挂载和换源都通过同一准备操作交接。
export function usePreparation() {
  const [state, show] = useState<View>();
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  async function prepare(options: OpenRequest, restoreStart?: number) {
    active.current?.abort();
    const controller = (active.current = new AbortController());
    const signal = AbortSignal.any([controller.signal, options.signal, lifetime]);
    const request = { ...options, signal };
    const { input, manifest } = options;
    const start = restoreStart ?? performance.now();
    const restoring = restoreStart !== undefined;
    const cancel = () => cancelRead(controller, 'user');
    try {
      return await openSource(request, (next) => {
        if (!signal.aborted) show({ ...next, start, signal, locale: input.locale, manifest, restoring, cancel });
      });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (active.current === controller) {
        active.current = null;
        show(undefined);
      }
    }
  }
  return { prepare, view: state && <Preparing state={state} /> };
}
