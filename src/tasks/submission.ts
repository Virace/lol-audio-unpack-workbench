import type {
  BatchJob,
  LibraryGroup,
  LocalSelection,
  OutputOptions,
  SaveSingleQuery,
  SelectionItem,
  SelectionJob,
  StartQuery,
} from '../../contract/v1/operations';
import { t } from '../shared/i18n';
import { capabilities, has } from '../shared/runtime';

export type SelectionPayload = SelectionJob & { label: string; items: SelectionItem[] };
export type Submission = (BatchJob & { label: string }) | SelectionPayload;
export type StartTask = (
  payload: Submission,
  signal: AbortSignal,
  onCopy?: () => void,
) => Promise<'started' | 'change' | 'cancel'>;

function checkPositions(items: SelectionItem[]): asserts items is LocalSelection[] {
  if (!items.length || items.some((item) => !item.stamp || !item.source))
    throw new Error(
      t('声音位置已失效，请重新选择。', 'These locations are no longer valid. Select the sounds again.'),
    );
}

type LibraryItem = LocalSelection & { scope: LibraryGroup[0] };
type Group = Pick<LibraryItem, 'scope' | 'source' | 'stamp'> & {
  numbers: [number, number][];
  events: Map<string | null, number>;
};

// 按库、容器和查询凭据压缩跨页选择。保留原始顺序、同号来源和各位置的首选事件。
function packSelection(items: LibraryItem[]): LibraryGroup[] {
  const groups = new Map<string, Group>();
  for (const { scope, source, stamp, id, preferred = null } of items) {
    const key = JSON.stringify([scope, source, stamp]);
    let group = groups.get(key);
    if (!group) {
      group = { scope, source, stamp, numbers: [], events: new Map() };
      groups.set(key, group);
    }
    const { numbers, events } = group;
    if (!events.has(preferred)) events.set(preferred, events.size);
    numbers.push([id, events.get(preferred)!]);
  }
  return [...groups.values()].map(({ scope, source, stamp, numbers, events }) => {
    const group: LibraryGroup = [scope, source, numbers, [...events.keys()]];
    // 由客户端直接收藏的记录保留入库前的查询凭据。
    if (stamp !== scope.library) group.push(stamp);
    return group;
  });
}

export function supportsTaskFormat({ format, sample_format }: Pick<OutputOptions, 'format' | 'sample_format'>) {
  const { targets, formats, samples } = capabilities.delivery;
  return (
    targets.includes('task') &&
    formats.includes(format) &&
    (format === 'wem' || (!!sample_format && samples?.includes(sample_format) === true))
  );
}

export function batchExportAvailable() {
  const { targets, multiple } = capabilities.delivery;
  return targets.includes('task') && multiple === true;
}

function checkExport(options: OutputOptions) {
  if (!supportsTaskFormat(options)) {
    throw new Error(
      t('无法按所选格式导出，请核对导出设置。', 'The selected format is unavailable. Check your export settings.'),
    );
  }
}

export function startQuery(payload: Submission, submission: string): StartQuery {
  if (payload.action === 'export') checkExport(payload);
  if (payload.kind === 'batch') {
    if (
      !has('batch') ||
      !capabilities.delivery.targets.includes('task') ||
      (payload.action === 'archive' && !has('library')) ||
      (payload.action === 'export' && !batchExportAvailable())
    )
      throw new Error(t('此来源不支持所选批量操作。', 'This batch action is unavailable for this source.'));
    return { ...payload, submission };
  }
  const { items, ...options } = payload;
  checkPositions(items);
  if (items.length > 1 && !capabilities.delivery.multiple)
    throw new Error(t('每次只能导出一条声音。', 'Export one sound at a time.'));
  if (items.length > 1000 && items.every((item): item is LibraryItem => !!item.scope.library)) {
    return { ...options, library_groups: packSelection(items), submission };
  }
  return { ...options, items, submission };
}

export function singleQuery(payload: SelectionPayload, alongside: string): SaveSingleQuery {
  checkExport(payload);
  const { items, save_as, hardlink, group_event, ...options } = payload;
  checkPositions(items);
  if (items.length !== 1 || !save_as || hardlink || group_event)
    throw new Error(
      t('批量处理期间只能单条另存到其他目录。', 'Save one sound to a separate folder while the batch runs.'),
    );
  return {
    ...options,
    items: [items[0]],
    save_as,
    group_event,
    alongside,
    submission: crypto.randomUUID(),
  };
}
