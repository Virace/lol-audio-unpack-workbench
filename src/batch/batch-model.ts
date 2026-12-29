import { batchFormats as formats, batchSamples as samples } from '../delivery/formats';
import type { BatchTarget } from '../../contract/v1/operations';
import type { settings } from '../settings/preferences';
import type { Task, TaskContext } from '../tasks/task-types';
import type { Family, SkinSelection } from '../skins/skin-model';
import { organizedOptions } from '../tasks/task-view';
import { batchExportAvailable } from '../tasks/submission';
import { cleanPath } from '../shared/paths';
import { t } from '../shared/i18n';
import { has, hasLobby } from '../shared/runtime';
import type { Entry, Source } from '../shared/game-source';
import type { ClassicWarning } from '../shared/classic-champions';
export type { Entry, Source } from '../shared/game-source';
export type BatchContext = Omit<TaskContext, 'source'> & {
  source: Source | null;
  settings: typeof settings;
  task?: Task | null;
  choose: () => void;
  pick: (kind: 'directory') => Promise<string | null>;
  start: (payload: BatchPayload & { label: string }) => Promise<unknown>;
};

type Target = Required<Pick<BatchTarget, 'id' | 'skins'>>;
export type ObjectRange = { group: Entry[]; targets: Target[] };
export type BatchState = {
  selected: SkinSelection;
  classicWarning?: ClassicWarning;
  preset: string;
  tab: string;
  search: string;
  action: Task['action'];
  filter: 'all' | 'VO' | 'SFX' | 'MUS' | 'onlyLobby';
  lobby: boolean;
  unique_only: boolean;
  output: string;
  saveAs: boolean;
  organized: boolean;
  includeVersion: boolean;
  advanced: boolean;
  format: keyof typeof formats;
  sample_format: keyof typeof samples;
  hardlink: boolean;
  group_type: boolean;
  group_event: boolean;
  separate: boolean;
};
export type Patch = (changes: Partial<BatchState>) => void;
export type BatchDraft = {
  reviews: Map<string, Family>;
  key: string;
  defaultOutput: string;
  state: BatchState;
  scroll: number;
};

export function defaultOutput(output: string) {
  return { output, saveAs: false, organized: false, includeVersion: false };
}

// 同一范围切页后恢复选择。手动提交的版本原样保留，来源文件变化独立使缓存失效。
export function loadDraft(source: Source, options: typeof settings, previous?: BatchDraft): BatchDraft {
  const { scope, builds, source_stamp, entries } = source;
  const key = JSON.stringify([scope, builds, source_stamp, entries.map((e) => [e.id, e.prime_alias])]);
  const retained = previous?.key === key ? previous : undefined;
  const { output } = options;
  const { hardlink, group_type, group_event, separate, format, sample_format } = has('profile')
    ? options
    : (retained?.state ?? options);
  return {
    key,
    reviews: retained?.reviews ?? new Map(),
    defaultOutput: output,
    scroll: retained?.scroll ?? 0,
    state: {
      selected: new Map(),
      preset: '',
      tab: 'all',
      search: '',
      action: batchExportAvailable() ? 'export' : 'audit',
      filter: 'all',
      lobby: hasLobby(source),
      unique_only: false,
      advanced: false,
      ...(retained?.state ?? defaultOutput(output)),
      ...(retained && retained.defaultOutput !== output && defaultOutput(output)),
      hardlink: has('library') && hardlink,
      group_type,
      group_event,
      separate,
      format: Object.hasOwn(formats, format) ? format : 'wav',
      sample_format: Object.hasOwn(samples, sample_format) ? sample_format : 'pcm16',
    },
  };
}

export const onlyLobby = (state: BatchState) => state.action !== 'audit' && state.filter === 'onlyLobby';
export const onlyMusic = (state: BatchState) => state.action !== 'audit' && state.filter === 'MUS';

export const supportsLobby = (filter: BatchState['filter']) =>
  filter === 'all' || filter === 'VO' || filter === 'SFX';

export function targetMode(group: Entry[], id: string) {
  return group.length > 1 ? (id === group[0].id ? 'regular' : 'classic') : '';
}

// 确认框与提交共用此快照，避免确认期间的音乐查询改变处理范围。
export function buildPayload(
  source: Source,
  state: BatchState,
  range: { selected: ObjectRange[]; hasHero: boolean },
) {
  const { scope, builds, source_stamp } = source;
  const { action, filter, format } = state;
  const { selected, hasHero } = range;
  if (!selected.length) throw new Error(t('本次没有可用目标', 'No targets match this selection.'));
  const targets = selected.flatMap(({ group, targets }) =>
    targets.map((target) => ({
      ...target,
      object: group[0].id,
      name: group[0].name,
      mode: targetMode(group, target.id),
    })),
  );
  const shared = {
    kind: 'batch' as const,
    scope,
    builds,
    source_stamp,
    targets,
    filter: action === 'audit' ? ('all' as const) : filter === 'onlyLobby' ? ('category' as const) : filter,
    category: onlyLobby(state) ? 'Lobby' : '',
    lobby:
      hasHero &&
      hasLobby(source) &&
      (onlyLobby(state) || (action !== 'audit' && state.lobby && supportsLobby(filter))),
    unique_only:
      has('sharing') &&
      hasHero &&
      action !== 'audit' &&
      (action === 'archive' || !has('setup')) &&
      state.unique_only,
  };
  if (action === 'audit') return { ...shared, action, filter: 'all' as const };
  if (action === 'archive') return { ...shared, action };
  const output = cleanPath(state.output);
  if (!output) throw new Error(t('请选择导出目录', 'Choose an export folder.'));
  const layout = organizedOptions(!state.saveAs || state.organized, state.saveAs && state.includeVersion, state);
  return {
    ...shared,
    action,
    ...layout,
    output,
    format,
    sample_format: state.sample_format,
    save_as: state.saveAs,
    separate: layout.group_event || (layout.organized && state.separate && hasHero),
    hardlink: has('library') && state.hardlink && format !== 'wav',
  };
}
export type BatchPayload = ReturnType<typeof buildPayload>;
