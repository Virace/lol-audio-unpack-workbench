import type { Localized, Subject, Skin, TrackNames } from '../../contract/v1';
import { settings } from '../settings/preferences';
import { language, refreshText, t, type Language } from './i18n';
import { localeName } from './game-locales';
import type { Source } from './game-source';
import { has } from './runtime';
export type { NameLocales } from '../../contract/v1';
export { useTextRevision as useGameNames } from './i18n';

let source: Source | undefined;
export function setNameSource(value: Source) {
  source = value;
  refreshText();
}
export function gameLocales() {
  return source?.name_locales;
}
export function audioLocale() {
  return source?.locale;
}
export function nameLanguage(lang = language()): Language | 'audio' {
  return has('gameNames') && settings.display_names === 'audio' ? 'audio' : lang;
}
export function localized<T>(data?: Localized<T>, lang: Language | 'audio' = nameLanguage()) {
  return lang === 'audio' ? undefined : data?.[lang];
}
export function localizedName(row: { name: string; localized?: Localized }, lang?: Language) {
  return localized(row.localized, nameLanguage(lang))?.name || row.name;
}
export function subjectText(row: Subject, lang: Language | 'audio' = nameLanguage()) {
  return localized(row.localized, lang) ?? row;
}

// 保留原始 owner 和上下文供收藏、定位。在新记录上另外附上可用的译名。
export function ownerNames(entry: { localized?: Localized; special?: string }, skin?: Skin, suffix?: string) {
  if (!entry.localized) return;
  const names: TrackNames = {};
  for (const lang of ['zh', 'en'] as const) {
    const text = entry.localized[lang];
    if (!text) continue;
    const name = text.name + (entry.special ? ' · 经典' : '');
    const variant = suffix || (skin && (skin.skin === 0 ? '原皮肤' : skin.localized?.[lang]?.name || skin.name));
    names[lang] = { name, owner: variant?.includes(name) ? variant : [name, variant].filter(Boolean).join(' · ') };
  }
  return names;
}

export function nameFallback(lang = language(), preference = settings.display_names) {
  const locales = gameLocales();
  if (!locales || !has('gameNames')) return '';
  if (!locales.source && source?.manifest && !source.manifest.lcu)
    return t(
      '未加载 LCU 资料，部分名称显示为原名或编号。仍可试听。',
      'LCU data is unavailable. Some names appear as aliases or IDs. You can still preview audio.',
    );
  if (!locales.source)
    return t(
      '当前客户端缺少游戏名称资料，将保留可用原名或编号。',
      'Game names are missing. Available names or IDs will be shown.',
    );
  if (preference === 'ui' && locales[lang]) return '';
  const target = preference === 'ui' ? lang : audioLocale();
  if (!target || target === locales.source || (target.startsWith('en_') && locales.source.startsWith('en_')))
    return '';
  const wanted = localeName(target),
    actual = localeName(locales.source);
  return t(
    `当前客户端缺少${wanted}资料，改用${actual}名称。配音不变。`,
    `This client has no ${wanted} game data. Using ${actual} names. Audio is unaffected.`,
  );
}
