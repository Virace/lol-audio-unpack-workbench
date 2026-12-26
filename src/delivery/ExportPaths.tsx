import type { DeliveryPreview, Filename, Position } from '../../contract/v1';
import { CopyNumber } from '../shared/dialog';
import { errorText } from '../shared/http';
import { formatNumber, t } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { displayFolder } from '../shared/paths';
import { has } from '../shared/runtime';
import { fileLabel } from './preview';
import { DeliveryMeter, Failures } from './DeliveryFeedback';
import { FilePages } from './FilePages';
import type { DownloadProgress } from './download-feedback';

export function DownloadPaths({
  items,
  result,
  error,
  progress,
  signal,
}: {
  items: Position[];
  result?: DeliveryPreview;
  error?: unknown;
  progress?: DownloadProgress;
  signal?: AbortSignal;
}) {
  if (!result && !error)
    return (
      <div className="export-paths" id="export-path">
        <DeliveryMeter progress={progress} signal={signal} fallback={t('规划输出', 'Planning files')} />
      </div>
    );
  if (!result) return <ExportPaths root="" error={error} />;
  const { archive, files, skipped, failures } = result;
  const count = formatNumber(files.length);
  return (
    <div className="export-paths" id="export-path" role="status">
      {files.some((file) => file.name_fallback) && (
        <small className="delivery-warning">
          {t(
            '部分名称缺少对应译名，已保留原名。',
            'Some translations are missing. Those names keep their original text.',
          )}
        </small>
      )}
      {skipped > 0 && (
        <small>
          {t(
            `已排除 ${formatNumber(skipped)} 条共用音频。`,
            skipped === 1 ? 'Excluded one shared sound.' : `Excluded ${formatNumber(skipped)} shared sounds.`,
          )}
        </small>
      )}
      {!!failures?.length && (
        <>
          <small className="delivery-warning">
            {files.length
              ? t(
                  '部分文件无法规划，仍可下载其余音频。',
                  'Some files could not be planned. The others can still be downloaded.',
                )
              : t('全部文件规划失败，未发起下载。', 'No files could be planned. No download started.')}
          </small>
          <Failures failures={failures} items={items} />
        </>
      )}
      {!files.length && !failures?.length && <small>{t('没有符合条件的音频。', 'No matching sounds.')}</small>}
      {files.length > 0 && (
        <>
          <small className="line">
            <Icon name="folder" size={14} />
            {archive
              ? t(
                  `ZIP 内路径（${count} 个文件）`,
                  files.length === 1 ? 'ZIP contents (1 file)' : `ZIP contents (${count} files)`,
                )
              : t('建议文件名', 'Suggested file name')}
          </small>
          {archive && <strong className="mono">{archive}</strong>}
          <FilePages
            files={files}
            render={({ folder, stem, suffix }) => (
              <span className="mono" key={[folder, stem, suffix].join('/')}>
                {folder && <strong>{folder}/</strong>}
                {stem}
                {suffix}
              </span>
            )}
          />
        </>
      )}
    </div>
  );
}

type Props = {
  root: string;
  filename?: string;
  files?: Filename[];
  error?: unknown;
  single?: boolean;
  batch?: boolean;
};

// 原件与 WAV 各展示一个完整路径。按事件分组时只展开首个目录，避免同一位置的多个事件挤出确认按钮。
export function ExportPaths({ root, files, error, filename = '', single, batch }: Props) {
  if (!has('exportPreview')) {
    return (
      root && (
        <small>
          {t('导出到', 'Export to')} <span className="mono">{root}</span>
        </small>
      )
    );
  }
  const group = files?.filter((file) => file.folder === files[0].folder);
  const title = single && root ? t('保存到', 'Save to') : t('路径示例', 'Example path');
  const empty = batch
    ? t('首个对象没有匹配音频，暂无路径示例。', 'No matching audio in the first target to preview.')
    : t('没有可预览的路径。', 'No path available to preview.');
  return (
    <div className="export-paths" id={batch ? 'batch-preview' : 'export-path'} role="status" aria-atomic="true">
      <small className="line">
        <Icon name="folder" size={14} />
        {title}
        {group &&
          files &&
          files.length > group.length &&
          t(`（共 ${formatNumber(files.length)} 个文件）`, ` (${formatNumber(files.length)} files in total)`)}
      </small>
      {!group?.length && root && <span className="mono">{root}</span>}
      {error ? (
        <small className="error" role="alert">
          {t('无法预览路径 · ', 'Path preview unavailable · ')}
          {errorText(error)}
          {error instanceof Error && 'requestId' in error && typeof error.requestId === 'string' && (
            <CopyNumber number={error.requestId} />
          )}
        </small>
      ) : !group ? (
        <small className="loading-label">
          <Icon name="spinner" size={14} />
          {fileLabel(root, '')}
        </small>
      ) : !group.length ? (
        <small>{empty}</small>
      ) : (
        group.map((file) => {
          const name = fileLabel('', filename, [file]);
          const relative = file.folder ? displayFolder(file.folder, name) : name;
          const path = root ? displayFolder(root, relative) : relative;
          return (
            <span className="mono" key={path}>
              <span className="muted">{path.slice(0, -relative.length)}</span>
              <strong>{relative.slice(0, -name.length)}</strong>
              {name}
            </span>
          );
        })
      )}
    </div>
  );
}
