import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Icon } from '../shared/Icon';
import { formatNumber, t, useLanguage } from '../shared/i18n';
import { capabilities, has } from '../shared/runtime';
import { Locked } from '../shared/Locked';
import { useMobileFind } from './MobileFind';
import { webSelectionLimit } from './sound-selection';

type Props = {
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

function SelectionBar({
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
      {notice && createPortal(notice, document.getElementById('warning')!)}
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
        ) : (
          <span>{summary()}</span>
        )}
        {listing && total > 0 && (
          <small role="status">{t(' · 切换目录会清空勾选', ' · Changing lists clears selections')}</small>
        )}
        {!review && busy && <span id="media-loading" aria-label={t('正在关联事件', 'Linking events')} />}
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
      </div>
    </>
  );
}

const root = createRoot(document.getElementById('selection-bar')!);
export function renderSelectionBar(props: Props) {
  root.render(<SelectionBar {...props} />);
}
