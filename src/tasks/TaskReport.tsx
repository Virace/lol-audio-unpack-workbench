import { errorText, localizedError, localizedMessage, ServiceDisconnected } from '../shared/http';
import { formatNumber, t } from '../shared/i18n';
import { useEffect, useRef, useState } from 'react';
import { modeText, statusText } from './task-view';
import { knownSection, objectRows, recordTitle, resultInfo, sectionLabel } from './task-report';
import { operations } from '../shared/operations';
import { lifetime } from '../shared/runtime';
import type { ReportRow, ReportPage, TaskResult } from '../../contract/v1/operations';

type ReportProps = { id: string; result: TaskResult; rows: ReportRow[] };
type Section = { field: string; page: number; data?: ReportPage; error?: unknown };

// 按对象请求明细，避免整个报告的记录同时驻留在浏览器内存中。
async function downloadReport(
  { id, result, rows }: ReportProps,
  signal: AbortSignal,
  progress: (count: number) => void,
) {
  const head = await operations.report({ id }, signal);
  if (!('id' in head) || head.id !== id)
    throw new Error(
      t('当前任务与报告不匹配，请重新选择。', 'This report does not match the task. Select it again.'),
    );
  const pieces: BlobPart[] = [JSON.stringify(head).slice(0, -1), ',"targets":['];
  for (const [target, row] of rows.entries()) {
    if (signal.aborted) return;
    progress(target + 1);
    const data = row.details ? await operations.report({ id, target }, signal) : row;
    if (!('target' in data))
      throw new Error(t('任务报告缺少对象详情。', 'The task report is missing target details.'));
    if (target) pieces.push(',');
    pieces.push(new Blob([JSON.stringify(data)]));
  }
  if (signal.aborted) return;
  const link = document.createElement('a');
  link.download = `lol-audio-${result.action}-${id}.json`;
  link.href = URL.createObjectURL(new Blob([...pieces, ']}'], { type: 'application/json' }));
  link.click();
  const release = () => {
    clearTimeout(timer);
    lifetime.removeEventListener('abort', release);
    URL.revokeObjectURL(link.href);
  };
  const timer = setTimeout(release, 30000);
  lifetime.addEventListener('abort', release, { once: true });
}

function Download(props: ReportProps) {
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<unknown>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function start() {
    const controller = new AbortController();
    request.current = controller;
    setError(undefined);
    setProgress(0);
    try {
      await downloadReport(props, controller.signal, setProgress);
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) setProgress(undefined);
    }
  }

  return (
    <>
      <div className="record-line">
        <b>{t('逐项结果', 'Results by target')}</b>
        <button
          type="button"
          className="btn btn-sec btn-xs"
          data-download=""
          disabled={progress != null}
          onClick={start}
        >
          {progress == null
            ? t('导出完整 JSON', 'Download full JSON')
            : t('准备 ', 'Preparing ') + formatNumber(progress) + ' / ' + formatNumber(props.rows.length)}
        </button>
      </div>
      <div className="batch-error" role="alert" data-error="">
        {error ? errorText(error) : ''}
      </div>
    </>
  );
}

function Records({
  data,
  field,
  page,
  select,
}: Required<Pick<Section, 'data' | 'field' | 'page'>> & { select: (field: string, page: number) => void }) {
  const step = (to: number, text: string) => (
    <button
      className="btn btn-xs btn-sec"
      data-section={field}
      data-index={to}
      disabled={to < 0 || to >= data.pages}
      onClick={() => select(field, to)}
    >
      {text}
    </button>
  );
  return (
    <>
      <div className="batch-pages">
        {step(page - 1, t('上一页', 'Previous'))}
        <span className="batch-hint">
          {t('第 ', 'Page ')}
          {formatNumber(page + 1)} / {formatNumber(data.pages)}
          {t(' 页', '')}
        </span>
        {step(page + 1, t('下一页', 'Next'))}
      </div>
      <div className="batch-records">
        {data.records.map((record, index) => (
          <details key={index}>
            <summary>{recordTitle(record)}</summary>
            <pre className="mono">{JSON.stringify(record, null, 2)}</pre>
          </details>
        ))}
      </div>
    </>
  );
}

type TargetProps = Pick<ReportProps, 'id'> & { row: ReportRow; index: number };
function Target({ id, row, index }: TargetProps) {
  const [section, setSection] = useState<Section>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function select(field: string, page = 0) {
    if (!knownSection(field)) return;
    request.current?.abort();
    const controller = (request.current = new AbortController());
    const { signal } = controller;
    setSection({ field, page });
    try {
      const data = await operations.report({ id, target: index, section: field, page }, signal);
      if (!('records' in data)) throw new Error(t('未取得本页记录。', 'The requested records are missing.'));
      if (!signal.aborted) setSection({ field, page, data });
    } catch (err) {
      if (!signal.aborted)
        setSection(err instanceof ServiceDisconnected ? undefined : { field, page, error: err });
    }
  }

  return (
    <section data-target={index}>
      <b>
        {modeText(row.mode) || row.target} · {statusText(row.status)}
      </b>
      {resultInfo(row).map((text) => (
        <div key={text} className="batch-hint">
          {text}
        </div>
      ))}
      {(row.error || row.reason) && (
        <div className="batch-error">
          {localizedError(row) || localizedMessage(row.reason_code, row.reason ?? '')}
        </div>
      )}
      {row.export && <div className="batch-hint mono">{row.export}</div>}
      <div className="batch-pages">
        {Object.entries(row.details || {}).map(
          ([field, count]) =>
            knownSection(field) && (
              <button
                key={field}
                className={section?.field === field ? 'fchip active' : 'fchip'}
                data-section={field}
                onClick={() => select(field)}
              >
                {sectionLabel(field)} ({formatNumber(count)})
              </button>
            ),
        )}
      </div>
      <div data-page="">
        {section &&
          (section.data ? (
            <Records
              key={section.field + ':' + section.page}
              field={section.field}
              page={section.page}
              data={section.data}
              select={select}
            />
          ) : (
            <div>{section.error ? errorText(section.error) : t('读取中…', 'Loading…')}</div>
          ))}
      </div>
    </section>
  );
}

export function TaskReport(props: ReportProps) {
  const { rows, id } = props;
  return (
    <>
      <Download {...props} />
      <div className="record-results">
        {objectRows(rows).map((group) => (
          <details key={group.key} className="info-card" open={group.status === 'failed'}>
            <summary>
              {group.name} · {statusText(group.status)} · {formatNumber(group.positions)}{' '}
              {t('个来源位置', group.positions === 1 ? 'location' : 'locations')}
            </summary>
            {group.entries.map(({ row, index }) => (
              <Target key={index} id={id} row={row} index={index} />
            ))}
          </details>
        ))}
      </div>
    </>
  );
}
