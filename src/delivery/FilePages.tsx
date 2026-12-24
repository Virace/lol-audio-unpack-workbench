import { useState, type ReactNode } from 'react';
import { formatNumber, t } from '../shared/i18n';

export function FilePages<T>({ files, render }: { files: T[]; render: (file: T, index: number) => ReactNode }) {
  const [page, setPage] = useState(0);
  const size = 10;
  const pages = Math.ceil(files.length / size);
  return (
    <>
      <div className="download-files" key={page}>
        {files.slice(page * size, (page + 1) * size).map(render)}
      </div>
      {pages > 1 && (
        <div className="line space">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            {t('上一页', 'Previous')}
          </button>
          <small>
            {formatNumber(page + 1)} / {formatNumber(pages)}
          </small>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            {t('下一页', 'Next')}
          </button>
        </div>
      )}
    </>
  );
}
