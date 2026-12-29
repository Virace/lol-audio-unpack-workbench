import { language, t, type Language } from '../shared/i18n';
import { errorWithId, localizedError } from '../shared/http';
import { label, labelId, subjectName } from '../shared/labels';
import { soundQuery } from '../shared/sound-query';
import { choice } from './sound-selection';
import type { Model, Option } from './filter-results';
import type { EventInfo, Group, Section, Track } from '../shared/track-types';
import type { RawEvent, Details } from '../../contract/v1/operations';
import { localized, nameLanguage, subjectText } from '../shared/game-names';

type EventModel = {
  tracks: Track[];
  events?: EventInfo[];
  parentEvents?: Set<string>;
  abilities: Record<string, string>;
  ability_names?: Details['ability_names'];
};
type CatalogModel = Model & { mixed?: boolean; busy?: boolean };
type Result = Omit<Group, 'start'>;

// 目录顺序不随译文变化。关联和位置始终来自服务端的本版声明。
const families = [
  'lobby',
  'combat',
  'ability',
  'interaction',
  'action',
  'match',
  'music',
  'ui_alerts',
  'gameplay',
  'scene',
  'mode',
  'other',
];
// 大厅 OGG 有可浏览的分类，没有 Wwise 事件名、动作或皮肤归属。
const lobbySection = { group: 'lobby', tag: 'champion_select', subjects: [] };
const order = [
  'attack',
  'kill',
  'assist',
  'P',
  'Q',
  'W',
  'E',
  'R',
  'ability',
  'first_encounter',
  'dialogue',
  'interaction',
  'movement',
  'idle',
  'recall',
  'death',
  'respawn',
  'shop',
  'item',
  'ping',
  'level_up',
  'interface',
  'announcer',
  'emote',
  'rune',
  'summoner_spell',
  'augment',
  'ultimate_ability',
  'environment',
  'building',
  'minion',
  'map_unit',
  'music',
  'music_sfx',
  'unit',
  'arena',
  'trait',
  'set_mechanic',
  'event',
  'match',
  'mode',
];

function actionTitle(tag: string, lang: Language) {
  if (tag === 'P') return lang === 'zh' ? label('passive', lang) + ' P' : 'P ' + label('passive', lang);
  if (tag === 'R') return 'R ' + label('ultimate', lang);
  return label(tag, lang);
}

function filterTitle(tag: string) {
  if (tag === 'interaction') return t('表情动作', 'Emotes');
  if (tag === 'ability') return t('未分槽', 'No Ability Key');
  if (tag === 'mode') return t('其他模式', 'Other Modes');
  return actionTitle(tag, language());
}

/** 软件标签和游戏专名分开选择，原始事件仍用于定位。 */
export function eventLabel(
  e: EventInfo,
  lang: Language = language(),
  namesLang: Language | 'audio' = nameLanguage(lang),
): string {
  if (e.itemHint != null) return (lang === 'zh' ? '编号线索 ' : 'ID Hint ') + e.itemHint;
  if (e.itemName) return localized(e.itemNames, namesLang)?.name || e.itemName;
  const names = e.subjects.map((subject) => {
    const name = subjectName(subjectText(subject, namesLang).name, lang);
    return subject.kind === 'skin_line' ? name + (lang === 'zh' ? '（系列）' : ' (skin line)') : name;
  });
  return [
    e.mode && e.mode !== 'both_modes' && label(e.mode, lang),
    e.tag === 'other'
      ? e.category
      : localized(e.abilityNames, namesLang) || e.abilityName || actionTitle(e.tag, lang),
    e.detail && label(e.detail, lang),
    names.join(lang === 'zh' ? '、' : ', '),
    e.control_only && label('control_only', lang),
  ]
    .filter(Boolean)
    .join(' · ');
}

function indexWords(e: EventInfo) {
  // 关键词始终来自两套词义及本地资料，与打开页面时的界面语言无关。
  const keys = new Set([e.group, e.tag, e.detail, ...e.subjects.map((s) => s.kind)]);
  const words = [e.name, e.category, e.abilityName, e.abilityNames?.zh, e.abilityNames?.en];
  for (const key of keys) if (key) words.push(key, label(key, 'zh'), label(key, 'en'));
  if (e.slot) words.push(e.slot + '技能', actionTitle(e.slot, 'zh'), actionTitle(e.slot, 'en'));
  if (e.control_only) words.push(label('control_only', 'zh'), label('control_only', 'en'));
  for (const s of e.subjects) {
    words.push(s.name, s.title, s.hero, ...(s.series ?? []));
    for (const text of Object.values(s.localized ?? {}))
      words.push(text.name, text.title, text.hero, ...(text.series ?? []));
    if (s.name.startsWith('subject_')) words.push(subjectName(s.name, 'zh'), subjectName(s.name, 'en'));
    if (s.number != null) {
      words.push('皮肤 ' + s.number + '号', 'skin ' + s.number);
      if (s.hero) words.push(s.hero + s.number);
    }
  }
  return words.filter(Boolean).join(' ').toLowerCase();
}

function normalizeSubject(subject: Section['subjects'][number]) {
  const kind = labelId(subject.kind);
  const id = labelId(subject.name);
  const name = ['skin_line', 'region', 'monster'].includes(kind) && id.startsWith('subject_') ? id : subject.name;
  return { ...subject, kind, name };
}

const invalidPosition = {
  get error() {
    return t('无法唯一定位，请刷新目录', 'Location unavailable or ambiguous. Refresh the list.');
  },
};

// 成对核对位置。媒体视图可先于事件显示，歧义项从第一次绘制起就不能试听、勾选或保存。
export function indexPositions(tracks: Track[]) {
  const index = new Map<string, Track | undefined>();
  const byId = new Map<number, Track>();
  function reject(track: Track) {
    if (!track.issue) {
      track.issue = invalidPosition.error;
      track.issue_detail ??= invalidPosition;
    }
  }
  for (const track of tracks) {
    if (typeof track.source !== 'string') track.source = '';
    if (!track.issue && track.issue_detail)
      track.issue = localizedError(track.issue_detail) || invalidPosition.error;
    if (!track.stamp || !Number.isSafeInteger(track.id) || !track.source.trim()) {
      reject(track);
      continue;
    }
    const other = byId.get(track.id);
    if (other) other.multiple = track.multiple = true;
    else byId.set(track.id, track);
    const key = JSON.stringify([track.id, track.source]);
    if (!index.has(key)) index.set(key, track);
    else {
      const prior = index.get(key);
      if (prior) reject(prior);
      reject(track);
      index.set(key, undefined);
    }
  }
  return index;
}

export function attachEvents(model: EventModel, events: RawEvent[], index = indexPositions(model.tracks)) {
  for (const track of model.tracks) track.events = [];
  const linked = events.map((raw) => {
    const tracks = raw.control_only
      ? []
      : raw.targets.map((pair) => index.get(JSON.stringify(pair))).filter((t) => t !== undefined);
    // 兼容旧服务的单一关联对象和扁平标签。双方引用同一事件，不复制动作和诊断。
    const e: EventInfo = {
      ...raw,
      fromParent: model.parentEvents?.has(JSON.stringify([raw.category, raw.name, raw.hash])),
      tracks,
      tag: labelId(raw.tag),
      group: labelId(raw.group ?? raw.tag),
      detail: raw.detail && labelId(raw.detail),
      subjects: (raw.subjects ?? (raw.subject ? [raw.subject] : [])).map(normalizeSubject),
      abilityName: raw.slot && model.abilities[raw.slot],
      abilityNames:
        raw.slot && model.ability_names
          ? { zh: model.ability_names.zh?.[raw.slot], en: model.ability_names.en?.[raw.slot] }
          : undefined,
      get label(): string {
        return eventLabel(this);
      },
      words: '',
    };
    for (const t of tracks) t.events!.push(e);
    // 事件名中有 MUS，但实际只引用了音效库。保留原名、原始分类和关联。
    if (e.tag === 'music' && tracks.length && tracks.every((t) => t.type === 'SFX')) {
      e.tag = 'music_sfx';
      if (e.group === 'music') e.group = 'music_sfx';
    }
    e.words = indexWords(e);
    return e;
  });
  model.events = linked;
  return linked;
}

// 勾选清单中的引用只保留名称与分类，不能用于按声明和技能筛选。
function attached(event: Pick<EventInfo, 'name' | 'category'>): event is EventInfo {
  return 'words' in event;
}

// 经典英雄可能为同一容器新增事件名，展开共享后仍可按这些名字查找。
function shared(track: Track, event?: EventInfo) {
  return (
    track.ordinary ||
    (track.inherited && (!event || event.fromParent || !track.partial)) ||
    (track.base && (!event || event.base))
  );
}

export function visibleEvent(model: Model, event: EventInfo) {
  if (!event.tracks.length) return model.showEmpty && !(model.hideShared && event.base);
  return !model.hideShared || event.tracks.some((t) => !shared(t, event));
}

// 目录和筛选采用同一顺序，分类内沿用原始事件顺序。
export function orderEvents<T extends Pick<Result, 'section'>>(list: T[]) {
  const compare = (values: string[], left: string, right: string) => {
    if (left === right) return 0;
    const a = values.indexOf(left);
    const b = values.indexOf(right);
    if (a === b) return left < right ? -1 : 1;
    return a < 0 ? 1 : b < 0 ? -1 : a - b;
  };
  return list.sort(({ section: a }, { section: b }) => {
    if (!a || !b) return Number(!a) - Number(!b);
    return compare(families, a.group, b.group) || compare(order, a.tag, b.tag);
  });
}

// 一个目录分组只计一次，不按音频条数放大。
export function tags(results: { section: Section }[], current: string, field: 'tag' | 'group' = 'tag'): Option[] {
  const counts = new Map<string, number>();
  if (current) counts.set(current, 0);
  for (const { section } of results) counts.set(section[field], (counts.get(section[field]) || 0) + 1);
  const keys = field === 'group' ? families : order;
  return [...new Set([...keys, ...counts.keys()])]
    .filter((k) => counts.has(k))
    .map((k) => [
      k,
      k === 'music' ? label(k) : (field === 'tag' ? filterTitle(k) : label(k)) + ' ' + counts.get(k),
    ]);
}

function hasLobby(model: Model) {
  return (
    !model.raw && !model.division && model.lobbyTracks?.some((t) => model.type === 'ALL' || t.type === model.type)
  );
}

export function subjectOptions(model: CatalogModel) {
  const kinds = new Map<string, Set<string>>();
  const eligible: Section[] = model.events.filter(
    (e) =>
      visibleEvent(model, e) &&
      (!model.raw || model.raw === e.category) &&
      (model.type === 'ALL' || e.tracks.some((t) => t.type === model.type && !(model.hideShared && shared(t, e)))),
  );
  if (hasLobby(model)) eligible.push(lobbySection);
  const group = model.busy || eligible.some((e) => e.group === model.group) ? model.group : '';
  const tag =
    group && (model.busy || eligible.some((e) => e.group === group && e.tag === model.tag)) ? model.tag : '';
  for (const e of eligible) {
    if ((group && e.group !== group) || (tag && e.tag !== tag)) continue;
    for (const s of e.subjects || []) {
      if (!kinds.has(s.kind)) kinds.set(s.kind, new Set());
      kinds.get(s.kind)!.add(s.name);
    }
  }
  return { group, tag, kinds };
}

export function groups(model: CatalogModel, query = soundQuery(model)) {
  const { tracks, events, view, type, tag, hideShared, division } = model;
  const { prefix, q, numeric } = query;
  const include = (e: EventInfo) => {
    const key = e.category.toLowerCase(),
      fields = key.split('_');
    if (
      view === 'events' &&
      model.subject &&
      !e.subjects?.some((s) => s.kind === model.subject || s.name === model.subject)
    )
      return false;
    return (
      (!model.raw || model.raw === e.category) &&
      (!prefix || prefix === 'id' || [key, fields[0], fields.at(-1)].includes(prefix))
    );
  };
  const matches = (t: Track) =>
    (type === 'ALL' || t.type === type) &&
    query.media.every((k: string) => t.type === k) &&
    (model.showFragments || !t.fragment) &&
    (!division || (division === 'shared' ? (t.skinUse?.count ?? 0) > 1 : t.skinUse?.count === 1));
  const exact = (t: Track) => String(t.id) === q;
  const music = type === 'MUS' || query.media.includes('MUS');
  const byEvent = view === 'events';
  const result: Result[] = [];
  if (
    hasLobby(model) &&
    (!prefix || prefix === 'id') &&
    (!byEvent ||
      (!model.subject &&
        (!model.group || model.group === lobbySection.group) &&
        (!tag || tag === lobbySection.tag)))
  ) {
    const list = model.lobbyTracks.filter((t) => matches(t) && query.file(t, lobbySection));
    if (list.length) result.push(!byEvent && q ? { list } : { section: lobbySection, list });
  }
  if (byEvent) {
    for (const e of events) {
      if ((model.group && e.group !== model.group) || (tag && e.tag !== tag) || !include(e)) continue;
      const whole = query.event(e);
      if (!whole && !numeric) continue;
      const list = e.tracks.filter((t) => matches(t) && (whole || exact(t)) && !(hideShared && shared(t, e)));
      if (
        list.length ||
        (whole && !e.tracks.length && visibleEvent(model, e) && type === 'ALL' && !query.media.length && !division)
      )
        result.push({ e, section: e, list });
    }
  }
  // 只在没有显式事件条件时补齐未关联音乐，保留真实事件分组，不伪造播放关系。
  if (!byEvent || (music && !model.group && !tag && !model.subject && !model.raw && !prefix)) {
    const hits = tracks.filter((t) => {
      if (!matches(t) || (hideShared && shared(t)) || (byEvent && t.events?.length)) return false;
      if ((model.raw || (prefix && prefix !== 'id')) && !t.events?.some((e) => attached(e) && include(e)))
        return false;
      if (numeric || prefix === 'id') return exact(t);
      return query.file(t) || t.events?.some((e) => attached(e) && include(e) && query.event(e));
    });
    // 先按原始媒体 ID 和关联事件查找，避免同内容的第二个 ID 被去重遮住。
    const seen = new Set<string>();
    const list = model.mixed
      ? hits.filter((t) => {
          const key = choice(t);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
      : hits;
    if (byEvent && list.length) result.push({ heading: 'unlinked_music', list });
    if (!byEvent) {
      for (let i = 0; i < list.length; i += 80) result.push({ list: list.slice(i, i + 80) });
    }
  }
  if (model.showFragments) {
    for (const group of result) {
      if (group.list.some((t) => t.fragment))
        group.list.sort((a, b) => Number(!!a.fragment) - Number(!!b.fragment));
    }
  }
  return result;
}

export function describeEvent(e: EventInfo) {
  if (e.control_only) return t('纯控制动作，无播放候选', 'Control action only. No playable clips.');
  const notes: string[] = [];
  if (e.error || e.error_code || e.cause) notes.push(errorWithId({ ...e, error: e.error || e.error_code }));
  function ids(text: string, values?: number[]) {
    if (values?.length) notes.push(text + values.join(t('、', ', ')));
  }
  if (e.targets && e.tracks.length < e.targets.length)
    notes.push(t('部分位置无法唯一定位', 'Some locations could not be uniquely identified'));
  ids(t('缺少媒体 ', 'Missing media '), e.missing_media);
  ids(
    t('缺少声音库 ', 'Missing sound banks '),
    e.missing_banks?.map(([id]) => id),
  );
  ids(
    t('声音库存在歧义 ', 'Ambiguous sound banks '),
    e.ambiguous_banks?.map(([id]) => id),
  );
  ids(t('缺少目标 ', 'Missing targets '), e.missing_ids);
  ids(t('不支持的节点 ', 'Unsupported nodes '), e.unsupported_ids);
  ids(t('空分支 ', 'Empty branches '), e.empty_ids);
  ids(t('嵌套事件未决 ', 'Unresolved nested events '), e.unresolved_events);
  const status = e.play_status || e.status;
  if (status && status !== 'complete' && status !== 'empty')
    notes.push(t('播放关系未确认 · ', 'Unverified playback links · ') + status);
  return (
    notes.join(' · ') || (e.tracks.length ? '' : t('该范围内没有播放候选', 'No playable clips in this selection.'))
  );
}

export function size(bytes?: number) {
  if (bytes == null) return '—';
  if (bytes < 1024) return bytes + ' B';
  return bytes >= 1048576 ? (bytes / 1048576).toFixed(2) + ' MB' : (bytes / 1024).toFixed(1) + ' KB';
}

export function basename(path: string) {
  return path.split(/[\\/]/).at(-1)!;
}
