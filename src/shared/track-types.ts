import type { ErrorRecord } from './http';

export const types = ['ALL', 'VO', 'SFX', 'MUS', 'other'] as const;

import type {
  TrackScope,
  AudioInfo,
  RawEvent,
  Subject,
  TrackNames,
  NameLocales,
  Localized,
  Skin,
} from '../../contract/v1';
export type { TrackScope, AudioInfo, SelectionItem } from '../../contract/v1';

// 组号仅在当前检索内有效。保留不同模式的原始资料，切换显示语言时重新取名。
export type SkinClaim = { skin: Skin; group: number; mode?: 'ordinary' | 'classic' };
export type SkinUse = { claims: SkinClaim[]; count?: number };

export type Track = {
  type: (typeof types)[number];
  id: number;
  source: string;
  // 旧收藏可以缺少字节数，不能把未知显示为零。
  bytes?: number;
  context: string;
  // 只用于定位说明文字中的来源段。version 标识已快照的收藏或选择，不能用它代替。
  contextSource?: string;
  scope: TrackScope;
  // key 标识一次查询中的播放位置。跨查询勾选优先使用 position，再按本次核实的共用关系取 choice。
  key: string;
  position?: string;
  choice?: string;
  audio_group?: number;
  partial?: boolean;
  skinUse?: SkinUse;
  saveAttempted?: boolean;
  stamp?: string;
  origin?: string;
  owner?: string;
  fragment?: boolean;
  title?: string;
  lobby?: 'choose' | 'ban' | 'sfx';
  asset_id?: number;
  issue?: string;
  issue_detail?: ErrorRecord;
  multiple?: boolean;
  skins?: number[];
  ordinary?: boolean;
  mode?: string;
  inherited?: boolean;
  base?: boolean;
  object?: string;
  localized?: TrackNames;
  name_locales?: NameLocales;
  version?: string;
  saved_at?: number | null;
  preferred?: string;
  tag?: string;
  group?: string;
  detail?: string;
  event?: string;
  category?: string;
  events?: (Pick<EventInfo, 'name' | 'category'> &
    Partial<Pick<EventInfo, 'label' | 'group' | 'tag' | 'detail'>>)[];
  info?: AudioInfo | (ErrorRecord & { error: string });
};

export type Section = {
  group: string;
  tag: string;
  subjects: Subject[];
};

// 页面补齐分组与关联对象，原始声明中的缺失、歧义和未决证据随事件一起保留。
export type EventInfo = Section &
  Omit<RawEvent, 'group' | 'subjects' | 'targets'> & {
    tracks: Track[];
    readonly label: string;
    abilityName?: string;
    abilityNames?: Localized<string>;
    itemName?: string;
    itemNames?: Localized;
    itemHint?: number;
    fromParent?: boolean;
    mode?: string;
    skinUse?: SkinUse;
    words: string;
    targets?: RawEvent['targets'];
  };

export type Group = {
  e?: EventInfo;
  section?: Section;
  heading?: string;
  detail?: () => string;
  list: Track[];
  start: number;
};

export type Row = { t: Track; e?: EventInfo; index: number };
