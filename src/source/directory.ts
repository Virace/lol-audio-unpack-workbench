import { directoryHandles } from '../shared/runtime';

// 浏览器会在小窗口和分屏中改变可用宽度。缩放时不能丢失已选的目录。
export const phone =
  !!(navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData?.mobile ||
  /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent);

export type Directory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
};
export type Remembered = { handle: Directory; locale: string };
export const canRemember = () => directoryHandles && !phone && 'indexedDB' in window;
export function pickDirectory() {
  const host = window as Window & { showDirectoryPicker?: (options: { mode: 'read' }) => Promise<Directory> };
  return host.showDirectoryPicker?.({ mode: 'read' });
}

// 必须在 drop 回调内获取 Promise，下一轮事件已无法访问 DataTransferItem。
export function droppedDirectory(data: DataTransfer | null) {
  const items = Array.from(data?.items ?? []).filter((item) => item.kind === 'file');
  const entry = items[0] as DataTransferItem & { getAsFileSystemHandle?: () => Promise<Directory | null> };
  if (items.length !== 1 || !entry?.getAsFileSystemHandle) return;
  const pending = entry.getAsFileSystemHandle();
  // 若用户立刻关闭弹窗，仍要处理跨窗口 Promise 的拒绝。
  pending.catch(() => {});
  return pending;
}

// 只在同源、显式启用的宿主中保存一个只读句柄。事务完成前不报告保存成功。
export function savedDirectory(change?: Remembered | null): Promise<Remembered | undefined> {
  if (!canRemember()) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const db = indexedDB.open('lau.directory.v1', 1);
    db.onupgradeneeded = () => db.result.createObjectStore('source');
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const connection = db.result;
      try {
        const tx = connection.transaction('source', change === undefined ? 'readonly' : 'readwrite');
        const store = tx.objectStore('source');
        const request = change === undefined ? store.get('last') : undefined;
        if (change === null) store.delete('last');
        else if (change) store.put(change, 'last');
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => {
          const record = request?.result;
          resolve(
            record?.handle?.kind === 'directory' &&
              typeof record.handle.queryPermission === 'function' &&
              typeof record.locale === 'string'
              ? record
              : undefined,
          );
        };
      } catch (error) {
        reject(error);
      } finally {
        connection.close();
      }
    };
  });
}
