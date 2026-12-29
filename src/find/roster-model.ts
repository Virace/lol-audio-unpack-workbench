import { nameLanguage } from '../shared/game-names';
import type { Source } from '../shared/game-source';
import { entryMatcher, entrySearchText, type SearchEntry } from '../shared/hero-search';
import { language, type Language } from '../shared/i18n';
import { compareRosterEntries, rosterLetter } from '../shared/roster';
import { capabilities, has } from '../shared/runtime';

export type Section = 'champion' | 'map' | 'item';
export type CatalogEntry = Omit<SearchEntry, 'group'> & {
  group: Section;
  unavailable?: boolean;
  icon?: string | boolean;
  events?: string[];
  positions?: number;
};

// 清单给出的是地图 WAD 总大小，不能据此推算本次下载量或缓存命中情况。
const largeMapBytes = 2 * 1024 ** 3;
export function isLargeCdnMap(source: Source, entry: CatalogEntry) {
  const bytes = entry.wad_bytes ?? 0;
  return (
    !!source.manifest &&
    entry.group === 'map' &&
    entry.id !== 'map:0' &&
    !entry.unavailable &&
    Number.isSafeInteger(bytes) &&
    bytes >= largeMapBytes
  );
}

// 候选来源和活动来源可以各自持有名单。排序只用传入条目及显示偏好，不提前切换全局来源。
const rosters = new WeakMap<Source['entries'], CatalogEntry[]>();
export function rosterEntries(source: Source) {
  const previous = rosters.get(source.entries);
  if (previous) return previous;
  const entries: CatalogEntry[] = source.entries.filter((entry) => capabilities.targets.includes(entry.group));
  if (has('items') && capabilities.targets.includes('item') && entries.some((e) => e.id === 'map:0')) {
    entries.push({ id: 'items', group: 'item', name: '全部装备事件', title: '含未识别的事件', number: 0 });
  }
  rosters.set(source.entries, entries);
  return entries;
}

type Grouped = { pool: CatalogEntry[]; groups: Map<string, CatalogEntry[]> };
const sections = new WeakMap<CatalogEntry[], Map<string, Grouped>>();

export function groupedEntries(
  entries: CatalogEntry[],
  category: Section,
  q: string,
  hints: boolean,
  lang: Language,
) {
  const heroes = category === 'champion';
  const key = heroes && !q ? [category, lang, nameLanguage(lang)].join('/') : '';
  const previous = key && sections.get(entries)?.get(key);
  if (previous) return previous;
  const matches = entryMatcher(q, lang);
  // 只折叠可从普通英雄打开的已知关联。旧提供方和缺主款的条目仍可直接检索。
  const paired = new Map<string, CatalogEntry>();
  if (heroes && has('family') && has('multiSkin')) {
    const ids = new Set(entries.filter((e) => e.group === 'champion' && !e.special).map((e) => e.id));
    for (const entry of entries)
      if (entry.special && entry.prime_alias && ids.has(entry.prime_alias) && !paired.has(entry.prime_alias))
        paired.set(entry.prime_alias, entry);
  }
  const pool = entries.filter((e) => {
    if (
      e.group !== category ||
      (e.events && e.hint !== hints) ||
      (e.prime_alias && paired.get(e.prime_alias) === e)
    )
      return false;
    const classic = paired.get(e.id);
    return matches(e) || (!!classic && matches(classic));
  });
  if (category !== 'item') pool.sort((a, b) => compareRosterEntries(a, b, lang));
  const groups = new Map<string, CatalogEntry[]>();
  if (key) {
    for (const entry of pool) {
      const letter = rosterLetter(entry, lang);
      if (!groups.has(letter)) groups.set(letter, []);
      groups.get(letter)!.push(entry);
    }
    if (!sections.has(entries)) sections.set(entries, new Map());
    sections.get(entries)!.set(key, { pool, groups });
  }
  return { pool, groups };
}

// 名单不含语音条数。优先选原皮声音较少的阿木木，缺席时按左栏顺序选第一位普通英雄。
export function defaultChampion(entries: CatalogEntry[]) {
  const { pool } = groupedEntries(entries, 'champion', '', false, language());
  return pool.find((entry) => entry.id.toLowerCase() === 'amumu') ?? pool.find((e) => !e.special);
}

/** 先按左栏初次展示的顺序准备普通英雄，再补充经典模式。 */
export function prepareRoster(source: Source): CatalogEntry[] {
  const entries = rosterEntries(source);
  const lang = language();
  for (const entry of entries) entrySearchText(entry, lang);
  const pool = groupedEntries(entries, 'champion', '', false, lang).pool;
  const shown = new Set(pool);
  return [...pool, ...entries.filter((e) => e.special && !shown.has(e))];
}
