import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { capabilities, has } from '../shared/runtime';
import { Locked } from '../shared/Locked';
import { useMobileFind } from './MobileFind';
import { SoundIndexSlot } from './SoundIndex';
import { webSelectionLimit } from './sound-selection';
import { ParameterNotice } from './AudioInfo';
import type { watchParameters } from './parameters';
import { ReadFeedback } from '../shared/ReadFeedback';
import { errorText } from '../shared/http';
import { useReview, type SkinReview } from '../skins/skin-session';

type Props = {
  parameters: ReturnType<typeof watchParameters>;
  signal: AbortSignal;
  sharing?: SkinReview;
  onRetrySharing(): void;
  retry?: boolean;
  warning: () => string;
  summary: () => string;
  available: number;
  count: number;
  total: number;
  review: boolean;
  busy: boolean;
  checking: boolean;
  canUndo: boolean;
  onAll(checked: boolean): void;
  onReview(): void;
  onUndo(): void;
  onClear(): void;
  onReload(): void;
};

function Activity({ label, signal }: { label: string; signal?: AbortSignal }) {
  return (
    <span className="selection-activity">
      <span className="loading-label" role="status">
        <Icon name="spinner" size={13} />
        {label}
      </span>
      {signal && <ReadFeedback signal={signal} layout="compact" />}
    </span>
  );
}

function SharingNotice({ review, retry }: { review: SkinReview; retry(): void }) {
  useLanguage();
  const state = useReview(review);
  if (state.phase === 'loading')
    return <Activity label={t('正在核对独立音频', 'Checking unique audio')} signal={state.signal} />;
  if (state.phase !== 'failed' && state.phase !== 'partial') return null;
  return createPortal(
    <div role="status">
      {t('尚未核实这款皮肤的独立音频', 'Unique audio for this skin is unverified')}
      {state.phase === 'failed' && ' · ' + errorText(state.error)}
      <button className="btn btn-sec btn-xs" onClick={retry}>
        {t('重试核对', 'Retry check')}
      </button>
    </div>,
    document.getElementById('warning')!,
  );
}

function SelectionBar({
  parameters,
  signal,
  sharing,
  onRetrySharing,
  retry,
  warning,
  summary,
  available,
  count,
  total,
  review,
  busy,
  checking,
  canUndo,
  onAll,
  onReview,
  onUndo,
  onClear,
  onReload,
}: Props) {
  useLanguage();
  const mobile = useMobileFind();
  const notice = warning();
  const multiple = capabilities.delivery.multiple;
  const listing = capabilities.selection === 'listing';
  const all = count > 0 && count === available;
  const picked = formatNumber(count);
  const limit = webSelectionLimit();
  const selectedTotal = formatNumber(total) + (limit ? ' / ' + formatNumber(limit) : '');
  const results = formatNumber(available);
  const selectLabel = all ? t('取消结果', 'Deselect all') : t('全选结果', 'Select all');
  const description = t(
    `当前筛选结果中已选 ${picked} / ${results} 条`,
    `${picked} of ${results} results selected`,
  );
  return (
    <>
      {notice &&
        createPortal(
          <div role="status">
            {notice}
            {retry && (
              <button
                className="btn btn-sec btn-xs"
                data-action="retry-sounds"
                disabled={busy || checking}
                onClick={onReload}
              >
                {t('重试', 'Retry')}
              </button>
            )}
          </div>,
          document.getElementById('warning')!,
        )}
      <ParameterNotice parameters={parameters} />
      {!multiple && !has('setup') && !review && <Locked label={t('全选结果', 'Select all')} />}
      {multiple && (
        <label className="line" hidden={review}>
          <input
            type="checkbox"
            id="select-results"
            checked={all}
            disabled={!available}
            title={description}
            aria-label={selectLabel + ' · ' + description}
            ref={(box) => {
              if (box) box.indeterminate = count > 0 && count < available;
            }}
            onChange={(e) => onAll(e.target.checked)}
          />
          <span id="select-label" title={description}>
            {mobile
              ? all
                ? t('取消', 'None')
                : t('全选', 'All')
              : selectLabel + (count ? t(' · 已选 ', ' · ') + picked : '')}
          </span>
        </label>
      )}
      <span id="result-summary" data-review={review} data-selected={!!total}>
        {review ? (
          <b>
            {mobile
              ? t('已选 ', 'Selected ') + selectedTotal
              : t(`已选清单 · ${selectedTotal} 条`, `Selection · ${selectedTotal}`)}
          </b>
        ) : busy && !available ? (
          <Activity label={t('正在读取声音', 'Loading sounds')} />
        ) : (
          <span className="selection-count" title={summary()}>
            {summary()}
          </span>
        )}
        {listing && total > 0 && (
          <small role="status" className="selection-scope">
            {t('切换目录会清空勾选', 'Changing lists clears selections')}
          </small>
        )}
        {!review && (checking || (busy && !!available)) && (
          <Activity
            label={checking ? t('正在检查来源', 'Checking source') : t('正在关联事件', 'Linking events')}
            signal={signal}
          />
        )}
        {sharing && <SharingNotice review={sharing} retry={onRetrySharing} />}
      </span>
      <div className="selection-tools">
        {!multiple && !has('setup') && (
          <Locked className="btn btn-ghost btn-xs" label={t('仅看已选', 'Selected')} />
        )}
        {multiple && (
          <>
            <button
              className="btn btn-ghost btn-xs"
              id="chosen-only"
              data-limit={limit}
              aria-pressed={review}
              title={
                review
                  ? t('返回上一次的查找结果', 'Return to the previous results')
                  : listing
                    ? t('查看当前目录已选的声音', 'Review selected sounds in this list')
                    : t(
                        '查看跨英雄、皮肤和地图的完整已选清单',
                        'View all selected sounds across champions, skins and maps',
                      )
              }
              disabled={!total && !review}
              onClick={onReview}
            >
              {review ? (
                <>
                  <Icon name="back" size={14} />{' '}
                  {mobile ? t('返回查找', 'Back') : t('返回查找', 'Back to results')}
                </>
              ) : (
                (mobile ? t('已选 ', 'Selected ') : t('仅看已选 ', 'Selected ')) + selectedTotal
              )}
            </button>
            <button className="btn btn-ghost btn-xs" data-action="clear" disabled={!total} onClick={onClear}>
              {mobile ? t('清空', 'Clear') : t('清空全部', 'Clear all')}
            </button>
            <button
              className="toolbar-icon"
              data-action="undo"
              aria-label={t('撤销选择', 'Undo selection')}
              data-tip={t('撤销选择', 'Undo selection')}
              disabled={!canUndo}
              onClick={onUndo}
            >
              <Icon name="undo" />
            </button>
          </>
        )}
        <button
          className={checking ? 'toolbar-icon checking' : 'toolbar-icon'}
          data-action="reload"
          aria-label={t('刷新', 'Refresh')}
          data-tip={t('检查当前来源是否变化，有变化时重新加载', 'Check for source changes and reload if needed')}
          hidden={review}
          disabled={busy || checking}
          onClick={onReload}
        >
          <Icon name="refresh" />
        </button>
        <SoundIndexSlot />
      </div>
    </>
  );
}

const root = createRoot(document.getElementById('selection-bar')!);
export function renderSelectionBar(props?: Props) {
  root.render(props ? <SelectionBar {...props} /> : null);
}
