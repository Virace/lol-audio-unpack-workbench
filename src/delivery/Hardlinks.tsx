import { useEffect, useMemo, useState } from 'react';
import type { HardlinkPreview, HardlinkPreviewQuery } from '../../contract/v1';
import { errorText, onReconnect, ServiceDisconnected } from '../shared/http';
import { t, useLanguage } from '../shared/i18n';
import { operations } from '../shared/operations';
import { has } from '../shared/runtime';

type Status = HardlinkPreview['status'];
export type LinkConflict = Extract<Status, 'different_volume' | 'unsupported'>;

export function linkExplanation() {
  return has('hardlinkPreview')
    ? t(
        '导出文件和库内原件共用一份数据。删除导出文件不影响原件，原地修改会同时改动原件。取消勾选不会解除已有链接。WAV 始终独立保存。',
        'Linked files share data with library originals. Deleting an export keeps the original. Editing it in place changes both. Turning this off keeps existing links. WAV files are always separate.',
      )
    : t(
        '仅限同一卷。原地修改会同时改动库内原件，WAV 始终独立保存。',
        'Both folders must be on the same volume. Editing a linked file in place also changes the library original. WAV files are always separate.',
      );
}

export function linkReason(status: LinkConflict) {
  return status === 'unsupported'
    ? t('当前文件系统不支持硬链接。', 'This file system does not support hard links.')
    : t(
        '媒体库和导出目录位于不同磁盘，无法使用硬链接。',
        'The library and export folder are on different volumes. Hard links are unavailable.',
      );
}

export function linkHint(status: Status) {
  if (status === 'available') return '';
  if (status === 'unknown')
    return t(
      '无法确认是否支持硬链接，导出时将按选择尝试创建。',
      'Support is unknown. If selected, hard links will be tried during export.',
    );
  return (
    linkReason(status) + t('导出原始文件需要额外占用磁盘空间。', ' Exporting originals will use extra disk space.')
  );
}

export async function checkHardlinks(query: HardlinkPreviewQuery, signal: AbortSignal) {
  signal.throwIfAborted();
  const result = await operations.hardlinkPreview(query, signal);
  signal.throwIfAborted();
  if (!['available', 'unknown', 'different_volume', 'unsupported'].includes(result?.status))
    throw new Error(t('未收到有效的硬链接检查结果，请重试。', 'Invalid hard link check result. Try again.'));
  return result.status;
}

// 目录提示不改变勾选，也不作为提交依据。每次编辑都让上一轮结果失效，包括改回相同路径。
export function HardlinkHint({ output, library }: HardlinkPreviewQuery) {
  useLanguage();
  const query = useMemo(() => (library === undefined ? { output } : { library, output }), [library, output]);
  const [result, setResult] = useState<{ query: HardlinkPreviewQuery; status?: Status; error?: unknown }>();
  useEffect(() => {
    if (!has('hardlinkPreview') || !query.output || query.library === '') return;
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      try {
        const status = await checkHardlinks(query, signal);
        if (!signal.aborted) setResult({ query, status });
      } catch (error) {
        if (signal.aborted) return;
        setResult({ query, error });
        if (error instanceof ServiceDisconnected) onReconnect(signal, read);
      }
    }
    const timer = window.setTimeout(read, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  if (result?.query !== query) return null;
  const note = result.status ? linkHint(result.status) : errorText(result.error);
  return note ? (
    <small className="hardlink-hint" role="status">
      {note}
    </small>
  ) : null;
}
