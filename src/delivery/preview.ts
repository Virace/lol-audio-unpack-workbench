import { operations } from '../shared/operations';
import { useEffect, useState } from 'react';
import { onReconnect, ServiceDisconnected } from '../shared/http';
import { formatNumber, language, t, useLanguage, type Language } from '../shared/i18n';
import { displayFolder } from '../shared/paths';

import type { ExportPreview, Filename as FileName } from '../../contract/v1';
import { has } from '../shared/runtime';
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
