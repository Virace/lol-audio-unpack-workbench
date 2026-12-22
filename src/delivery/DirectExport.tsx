import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DirectDelivery, ExportFormat, Position, SampleFormat, SelectionItem } from '../../contract/v1';
import { backend, capabilities, context, has, listingSignal } from '../shared/runtime';
import { t, language } from '../shared/i18n';
import { closeDialog, dialogSignal, DialogFooter, showDialog, toast } from '../shared/dialog';
import { errorWithId } from '../shared/http';
import { permissionError, permissionMessage, type Pending } from '../shared/permission';
import { formats, samples } from './formats';
import { ExportNames, exportSource, useExportNames } from './ExportNames';
import { ExportPaths } from './ExportPaths';
import { useExportPreview } from './preview';

function DirectExport({
  items,
  initial,
  source,
}: {
  items: Position[];
  initial: ExportFormat;
  source: ReturnType<typeof exportSource>;
}) {
  const names = useExportNames(source);
  const limits = capabilities.delivery;
  const choices = limits.formats.filter((k) => Object.hasOwn(formats, k));
  const depths = (limits.samples ?? []).filter((k) => Object.hasOwn(samples, k));
  const [format, setFormat] = useState(choices.includes(initial) ? initial : choices[0]);
  const [sample, setSample] = useState(depths[0]);
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const [listing] = useState(listingSignal);
  const [request] = useState(dialogSignal);
  const preview = useMemo(
    () =>
      has('gameNames') && has('exportPreview') && !pending
        ? { item: items[0], format, ...names.options }
        : undefined,
    [items, format, names.options, pending],
  );
  const { files, error } = useExportPreview(preview);
  useLayoutEffect(() => {
    listing.addEventListener('abort', closeDialog, { once: true });
    return () => {
      listing.removeEventListener('abort', closeDialog);
    };
  }, [listing]);
  const disabled = busy || listing.aborted || request.aborted;
  const checking = !!preview && !files;
  async function send(target: DirectDelivery['target'], resume?: Pending) {
    if (disabled || checking || running.current || (resume && pending !== resume)) return;
    running.current = true;
    setBusy(true);
    setPending(undefined);
    setMessage('');
    const ctx = context(AbortSignal.any([listing, request]));
    try {
      // 用户点击直接进入适配器。继续授权只提交短期引用，不重新发送交付内容。
      const result = await (resume
        ? backend.continueAction?.({ action: 'write', request_ref: resume.request_ref }, ctx)
        : backend.deliver(
            {
              target,
              format,
              items,
              sample_format: format === 'wem' ? undefined : sample,
              naming_language: language(),
              ...names.options,
              submission: crypto.randomUUID(),
            },
            ctx,
          ));
      if (ctx.signal.aborted) return;
      if (
        !result ||
        result.status === 'chosen' ||
        result.status === 'accepted' ||
        (result.status === 'download_started' &&
          (target !== 'download' || !Number.isSafeInteger(result.count) || result.count < 1)) ||
        (result.status === 'written' && (target !== 'directory' || !Array.isArray(result.results)))
      )
        return setMessage(
          t(
            '交付结果不明确，请核对文件后再操作。',
            'Unknown delivery result. Check your files before trying again.',
          ),
        );
      if (result.status === 'needs_action') {
        if (
          !resume &&
          target === 'directory' &&
          result.action === 'write' &&
          result.request_ref &&
          backend.continueAction
        )
          return setPending(result);
        return setMessage(permissionMessage({ status: 'unavailable' }));
      }
      if (result.status === 'download_started') {
        closeDialog();
        toast(
          t(
            `已发起 ${result.count} 项下载，请在浏览器中查看。`,
            `Started ${result.count} download(s). Check your browser.`,
          ),
        );
      } else if (result.status === 'written') {
        const count = result.results.filter((entry) => entry.status === 'ok').length;
        const text = t(
          `已写入 ${count} / ${result.results.length} 个文件。`,
          `Wrote ${count} of ${result.results.length} files.`,
        );
        if (!result.results.length || count !== result.count || count !== result.results.length) {
          const failed = result.results.find((entry) => entry.status !== 'ok');
          return setMessage(
            text +
              ' ' +
              ((failed && errorWithId(failed)) || t('请核对目标目录。', 'Check the destination folder.')),
          );
        }
        closeDialog();
        toast(text);
      } else setMessage(permissionMessage(result));
    } catch (error) {
      if (!ctx.signal.aborted) setMessage(permissionError(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="export-form">
      {!pending && (
        <ExportNames
          names={names}
          source={source}
          disabled={disabled}
          fallback={files?.some((file) => file.name_fallback)}
        />
      )}
      {preview && <ExportPaths root="" files={files} error={error} />}
      {choices.length > 1 && (
        <label className="field">
          {t('格式', 'Format')}
          <select
            value={format}
            disabled={disabled || !!pending}
            onChange={(e) => setFormat(e.target.value as ExportFormat)}
          >
            {choices.map((k) => (
              <option key={k} value={k}>
                {formats[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {format !== 'wem' && (
        <label className="field">
          {t('采样格式', 'Sample format')}
          <select
            value={sample}
            disabled={disabled || !!pending}
            onChange={(e) => setSample(e.target.value as SampleFormat)}
          >
            {depths.map((k) => (
              <option key={k} value={k}>
                {samples[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>
        {formats[format]} ·{' '}
        {items.length === 1 ? String(items[0].id) : t(`${items.length} 条`, `${items.length} sounds`)}
      </p>
      {limits.targets.includes('directory') && !pending && (
        <p>
          {t(
            '请选择单独的输出目录。若浏览器询问，请允许写入该目录。',
            'Choose a separate output folder. If prompted, allow writes to that folder.',
          )}
        </p>
      )}
      {pending && <p role="status">{permissionMessage(pending)}</p>}
      {message && <p role="alert">{message}</p>}
      <DialogFooter>
        <button className="btn btn-sec" onClick={closeDialog}>
          {t('取消', 'Cancel')}
        </button>
        {pending ? (
          <button
            className="btn btn-primary"
            disabled={disabled}
            id="continue-write"
            onClick={() => void send('directory', pending)}
          >
            {t('允许写入目录', 'Allow write access')}
          </button>
        ) : (
          <>
            {limits.targets.includes('directory') && (
              <button
                className="btn btn-primary"
                disabled={disabled || checking}
                id="write"
                onClick={() => void send('directory')}
              >
                {t('保存到目录', 'Save to folder')}
              </button>
            )}
            {limits.targets.includes('download') && (
              <button
                className="btn btn-primary"
                disabled={disabled || checking}
                id="download"
                onClick={() => void send('download')}
              >
                {t('下载', 'Download')}
              </button>
            )}
          </>
        )}
      </DialogFooter>
    </div>
  );
}

export function deliverDirect(tracks: SelectionItem[], format: ExportFormat) {
  if (!tracks.length || (!capabilities.delivery.multiple && tracks.length !== 1)) return;
  const items: Position[] = [];
  for (const { scope, stamp, id, source, preferred } of tracks) {
    if (!stamp || !source || (!scope.source_ref && !scope.client && !scope.library))
      return toast(t('请重新选择声音。', 'Select the sound again.'));
    items.push({ scope, stamp, id, source, preferred });
  }
  showDialog(
    () => t('导出音频', 'Export audio'),
    <DirectExport items={items} initial={format} source={exportSource(tracks)} />,
  );
}
