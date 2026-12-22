import type { LayoutOptions, Task as Snapshot, TaskRecord } from '../../contract/v1/operations';
import type { Source } from '../shared/game-source';

export type {
  Overall,
  ReportRow,
  TaskRecord,
  TaskResult,
  TaskStatus,
  TaskSummary,
  Totals,
} from '../../contract/v1/operations';

// 断连是本页的观察状态，不覆盖服务端保留的任务终态或历史记录。
export type Task = Snapshot & { disconnected?: boolean };
export type CopyOptions = Pick<LayoutOptions, 'include_version' | 'group_event' | 'separate'>;

export type TaskContext = {
  source?: Pick<Source, 'entries'> | null;
  toast: (message: string) => void;
  blocked: () => boolean;
  cancel: () => void;
  recordsChanged: () => void;
  showLibrary: () => void;
  openFolder: (path: string, file?: string) => void;
  repeat: (record: TaskRecord) => Promise<unknown>;
  retry: (record: TaskRecord) => Promise<unknown>;
  retryFailed: (record: TaskRecord) => Promise<unknown>;
};
