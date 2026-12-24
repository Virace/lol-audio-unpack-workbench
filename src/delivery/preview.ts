import { operations } from '../shared/operations';
import { useEffect, useState } from 'react';
import { onReconnect, ServiceDisconnected } from '../shared/http';
import { formatNumber, language, t, useLanguage, type Language } from '../shared/i18n';
import { displayFolder } from '../shared/paths';

import type { DeliveryPreview, DirectPreview, ExportPreview, Filename as FileName } from '../../contract/v1';
import { backend, context, has, hasDownload } from '../shared/runtime';
import { cancelRead, readCall } from '../shared/read-progress';
import { trackDownload, validPlan, type DownloadProgress } from './download-feedback';
type Preview = { payload: ExportPreview; lang: Language; files: FileName[]; error?: unknown };

// 单条和批量都使用服务端规划的路径。调用方只在选择或布局改变时替换 payload。
export function useExportPreview(payload: ExportPreview | undefined): { files?: FileName[]; error?: unknown } {
  const lang = useLanguage();
  const [preview, setPreview] = useState<Preview>();
  useEffect(() => {
    if (!has('exportPreview') || !payload) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      if (signal.aborted || lang !== language()) return;
      try {
        const files = await operations.exportPreview(payload, signal);
        if (!signal.aborted && lang === language()) setPreview({ payload, lang, files });
      } catch (error) {
        if (signal.aborted || lang !== language()) return;
        setPreview({ payload, lang, files: [], error });
        // 断连提示由顶部统一显示。仍在查看本次选择时，只恢复只读的路径预览。
        if (error instanceof ServiceDisconnected) onReconnect(signal, load);
      }
    };
    void load();
    return () => controller.abort();
  }, [payload, lang]);

  // 在下一次 effect 启动前就让旧语言、旧格式的结果失效。
  return preview && preview.payload === payload && preview.lang === lang ? preview : {};
}

// 下载要对整张清单去重和分配文件名。预览只属于发起它的那一份参数，编辑后立即禁用旧结果。
export function useDownloadPreview(payload: DirectPreview | undefined, listing: AbortSignal, dialog: AbortSignal) {
  const [state, setState] = useState<{
    payload: DirectPreview;
    result?: DeliveryPreview;
    progress?: DownloadProgress;
    signal?: AbortSignal;
    error?: unknown;
  }>();
  useEffect(() => {
    if (!payload) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, listing, dialog]);
    const load = async () => {
      if (signal.aborted) return;
      const ctx = context(signal, 'previewDelivery');
      const progress = hasDownload('progress') ? trackDownload(ctx) : undefined;
      if (progress || ctx.onReadProgress) setState({ payload, progress, signal });
      try {
        const result = await readCall(ctx, async () => {
          const plan = await backend.previewDelivery!(payload, ctx);
          if (!validPlan(plan, payload))
            throw new Error(t('下载清单与当前选择不符。', 'The download plan does not match the selection.'));
          return plan;
        });
        if (ctx.signal.aborted) return;
        setState({ payload, result });
      } catch (error) {
        if (!ctx.signal.aborted) setState({ payload, error });
      } finally {
        progress?.finish();
      }
    };
    // 连续输入台词时合并查询，避免每个字符都请求一次跨对象比对。
    const timer = window.setTimeout(load, payload.filename ? 180 : 0);
    return () => {
      window.clearTimeout(timer);
      cancelRead(controller, 'selection');
    };
  }, [payload, listing, dialog]);
  return state?.payload === payload ? state : undefined;
}

export function fileLabel(root: string, filename: string, files?: FileName[]) {
  if (!files) return t('正在确认文件名…', 'Checking the file name…');
  if (!files.length) return '';
  const first = files[0];
  const name = filename.trim().replace(/\.(wem|ogg|wav)$/i, '') || first.stem;
  const matching = files.filter((file) => file.folder === first.folder);
  const suffix = matching.map((file) => file.suffix).join(' / ');
  const count = formatNumber(files.length);
  const more = files.length > matching.length ? t(`（共 ${count} 个文件）`, ` (${count} files in total)`) : '';
  const relative = name + suffix + more;
  return root ? displayFolder(displayFolder(root, first.folder), relative) : relative;
}
