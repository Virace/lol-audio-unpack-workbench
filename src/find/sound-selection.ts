import { capabilities, has } from '../shared/runtime';
import { versionLabel } from '../settings/preferences';
import { label } from '../shared/labels';
import { sourceLabel } from '../shared/track-labels';
import type { Track, Group, Row } from '../shared/track-types';

// 浏览器在内存中准备整个交付包。按已选位置计数，事件副本与导出格式不会重复占用名额。
export function webSelectionLimit() {
  return !has('setup') && !capabilities.delivery.targets.includes('task') ? 500 : undefined;
}

type Candidate = Pick<Row, 't' | 'e'>;
type Chosen = ReadonlyMap<string, Track>;

// 播放凭据 key 随查找范围变化。勾选用已核实的物理位置，提交始终沿用点选时的来源和事件。
const position = (t: Track) => t.position ?? t.key;
export const choice = (t: Track) => t.choice ?? position(t);

// 普通与经典联合浏览会额外核实同内容的其他位置。该分组仅在本次查询内有效，
// 不将先前实际选中的位置改写为另一种模式的首条，也不把偶然相同的 ID 当成共用声音。
export function syncFamilyChoices(tracks: Track[], chosen: Chosen) {
  const representatives = new Map<number, string>();
  for (const track of tracks) {
    const group = track.audio_group;
    if (group == null) continue;
    const previous = representatives.get(group);
    if (!previous || (!chosen.has(previous) && chosen.has(position(track)))) {
      representatives.set(group, position(track));
    }
  }
  for (const track of tracks) {
    if (track.audio_group != null) {
      track.choice = chosen.has(position(track)) ? position(track) : representatives.get(track.audio_group);
    }
  }
}

export function available<T extends Candidate>(rows: T[]) {
  const unique = new Map<string, T>();
  for (const row of rows) {
    const key = choice(row.t);
    if (!row.t.issue && !unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()];
}

export function selectedTrack(track: Track) {
  // 仅保留这条声音需要的事件信息，避免勾选一条就让整张地图的事件图常驻内存。
  const { events, ...item } = track;
  return { ...item, choice: position(track), events: events?.map(({ name, category }) => ({ name, category })) };
}

export function selectionGroups(chosen: Chosen) {
  const groups = new Map<string, Omit<Group, 'start'>>();
  const versions = new Set([...chosen.values()].map((t) => t.version));
  for (const t of chosen.values()) {
    const file = t.lobby ? '' : t.source.split(/[\\/]/).at(-1);
    const key = JSON.stringify([t.scope, t.version, t.owner, t.mode, t.lobby ? '' : t.source]);
    let group = groups.get(key);
    if (!group) {
      const detail = () =>
        [versions.size > 1 && t.version && sourceLabel(versionLabel(t.version)), t.mode && label(t.mode), file]
          .filter(Boolean)
          .join(' · ');
      group = { heading: t.owner, detail, list: [] };
      groups.set(key, group);
    }
    group.list.push(t);
  }
  return [...groups.values()];
}

export function groupSelection(tracks: Track[], chosen: ReadonlySet<string>) {
  const enabled = new Set(tracks.filter((t) => !t.issue).map(choice));
  let count = 0;
  for (const key of enabled) if (chosen.has(key)) count++;
  return { selected: count, total: enabled.size };
}

// 历史只保存选择快照。点选、整组勾选和全选结果共用一次撤销边界。
export class SoundSelection {
  private readonly history: Track[][] = [];
  private readonly items = new Map<string, Track>();

  constructor(
    private readonly describe: (row: Candidate) => Track,
    private readonly notify: () => void,
    private readonly onLimit: (limit: number, selected: number, added: number) => void,
  ) {}

  get chosen(): Chosen {
    return this.items;
  }
  get canUndo() {
    return this.history.length > 0;
  }

  // 换源或目录凭据失效后，撤销也不能取回原有位置。调用方会重绘整个目录。
  reset() {
    this.items.clear();
    this.history.length = 0;
  }

  private checkpoint() {
    this.history.push([...this.items.values()]);
    if (this.history.length > 12) this.history.shift();
  }

  update(rows: Candidate[], all?: { checked: boolean; automaticEvent: boolean }) {
    const live = available(rows);
    if (!live.length) return;
    const remove = all ? !all.checked : live.every(({ t }) => this.items.has(choice(t)));
    const limit = webSelectionLimit();
    if (!remove && limit && this.items.size + live.length > limit) {
      const added = live.reduce((count, { t }) => count + Number(!this.items.has(choice(t))), 0);
      if (this.items.size + added > limit) {
        this.notify();
        return this.onLimit(limit, this.items.size, added);
      }
    }
    this.checkpoint();
    for (const row of live) {
      const key = choice(row.t);
      if (remove) this.items.delete(key);
      else if (!this.items.has(key)) {
        const item = selectedTrack(this.describe(row));
        if (all?.automaticEvent) delete item.preferred;
        this.items.set(choice(item), item);
      }
    }
    this.notify();
  }

  undo() {
    const previous = this.history.pop();
    if (!previous) return;
    this.items.clear();
    for (const t of previous) this.items.set(choice(t), t);
    this.notify();
  }

  clear() {
    if (!this.items.size) return;
    this.checkpoint();
    this.items.clear();
    this.notify();
  }
}
