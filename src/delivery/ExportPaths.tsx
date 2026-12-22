import type { Filename } from '../../contract/v1';
import { CopyNumber } from '../shared/dialog';
import { errorText } from '../shared/http';
import { formatNumber, t } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { displayFolder } from '../shared/paths';
import { has } from '../shared/runtime';
import { fileLabel } from './preview';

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
        <small>{fileLabel(root, '')}</small>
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
