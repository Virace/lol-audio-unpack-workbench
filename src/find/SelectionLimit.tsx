import { closeDialog, DialogFooter, showDialog } from '../shared/dialog';
import { t, useLanguage } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { phone } from '../shared/phone';
import { downloads } from '../shell/Project';

function SelectionLimit({ limit, selected, added }: { limit: number; selected: number; added?: number }) {
  useLanguage();
  const remaining = Math.max(0, limit - selected);
  const status = remaining
    ? t(`已选 ${selected} 条，还能选 ${remaining} 条。`, `${selected} selected. You can add ${remaining} more. `)
    : t(`已选满 ${limit} 条。`, `All ${limit} slots are filled. `);
  return (
    <div className="selection-limit">
      <p role="alert">
        <strong>
          {added === undefined
            ? t(
                `已选 ${selected} 条，请减少到 ${limit} 条以内。`,
                `Reduce your selection from ${selected} to ${limit} sounds or fewer.`,
              )
            : status +
              t(
                `这次选择的 ${added} 条新声音未加入清单。`,
                added === 1 ? 'The new sound was not added.' : `The ${added} new sounds were not added.`,
              )}
        </strong>
      </p>
      <p>
        {phone
          ? t(
              '浏览器需要在内存中打包音频。请缩小筛选范围或分次导出。',
              'The browser builds the archive in memory. Narrow your filters or export in smaller groups.',
            )
          : t(
              '浏览器需要在内存中打包音频。请缩小筛选范围、分次导出，或下载离线版批量处理。',
              'The browser builds the archive in memory. Narrow your filters, export in smaller groups, or use the offline app for batch jobs.',
            )}
      </p>
      <DialogFooter>
        {!phone && (
          <a className="btn btn-sec" href={downloads} target="_blank" rel="noopener noreferrer">
            <Icon name="download" />
            {t('下载离线版', 'Download offline app')}
          </a>
        )}
        <button className="btn btn-primary" onClick={closeDialog}>
          {t('返回调整', 'Adjust selection')}
        </button>
      </DialogFooter>
    </div>
  );
}

export function showSelectionLimit(limit: number, selected: number, added?: number) {
  showDialog(
    () => t(`网页版最多选 ${limit} 条`, `Web limit · ${limit} sounds`),
    <SelectionLimit limit={limit} selected={selected} added={added} />,
  );
}
