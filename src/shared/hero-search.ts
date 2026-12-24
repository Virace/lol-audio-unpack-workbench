import type { Entry } from '../../contract/v1';
import { resources } from './resources';
import type { Language } from './i18n';
import { initials } from './initials';
import { labels } from './labels';
const { hero_keywords: table, search_terms: terms } = resources;

export type SearchEntry = Omit<Entry, 'group'> & {
  group: string;
  english?: string;
  hint?: boolean;
};

const classic: Record<string, string> = table.classic;
const keywords: Record<string, string> = table.keywords;
const heroes: Record<string, string[]> = terms.heroes;
const items: Record<string, string[]> = terms.items;

// 当前名单优先使用客户端核实的原英雄。离线收藏只有内部名，沿用词表中已核实的对应关系。
export function heroKeywords(alias?: string | null) {
  if (!alias) return '';
  const key = alias.toLowerCase();
  const hero = classic[key] || key;
  return [keywords[hero], ...(heroes[hero] || [])].filter(Boolean).join(' ');
}

// 旧来源只有一套名称。英文界面仍可使用其中的拉丁字母文本。
export function latinText(value?: string) {
  return value && /^[\p{Script=Latin}\p{P}\d &]+$/u.test(value) ? value : undefined;
}

// 名单条目属于各自的来源快照。只按原对象和界面语言复用检索文本，换版或换配音不会串用同名英雄。
const indexes: Record<Language, WeakMap<SearchEntry, string>> = { zh: new WeakMap(), en: new WeakMap() };
export function entrySearchText(entry: SearchEntry, lang: Language) {
  const index = indexes[lang];
  const previous = index.get(entry);
  if (previous !== undefined) return previous;
  const hero = entry.group === 'champion';
  const fields = [entry.id, entry.number, entry.prime_alias];
  if (entry.localized) {
    fields.push(entry.name, entry.title);
    for (const text of Object.values(entry.localized)) fields.push(text.name, text.title);
  }
  const map = entry.group === 'map';
  if (hero || map) fields.push(entry.name_en, entry.title_en);
  if (entry.prime_alias || entry.special) fields.push(labels.classic.en);
  if ((hero || map) && lang === 'en') {
    if (!entry.name_en) fields.push(latinText(entry.name.replace(/ · 经典$/, '')), latinText(entry.english));
    if (!entry.title_en) fields.push(latinText(entry.title));
  } else {
    fields.push(entry.name, entry.english, entry.title);
    if (hero) {
      const alias = entry.prime_alias || entry.id;
      fields.push(initials[alias], heroKeywords(alias));
      if (entry.prime_alias || entry.special) fields.push(labels.classic.zh);
    }
  }
  if (map) {
    for (const key of entry.number === 0 ? ['map_number', 'common_map'] : ['map_number']) {
      fields.push(labels[key].en);
      if (lang === 'zh') fields.push(labels[key].zh);
    }
  }
  if (entry.group === 'item' && !entry.hint) fields.push(items[entry.name]?.join(' '));
  if (entry.id === 'items') fields.push('全部装备事件', 'All item events');
  const text = fields.join(' ').toLowerCase();
  index.set(entry, text);
  return text;
}

// 名单和批量对象使用相同的界面语言。声音检索、收藏词表另按原始资料处理。
export function entryMatcher(query: string, lang: Language) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (entry: SearchEntry) => {
    if (!words.length) return true;
    const text = entrySearchText(entry, lang);
    return words.every((term) => text.includes(term));
  };
}
