import { has } from './runtime';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { latinText, type SearchEntry as Entry } from './hero-search';
import { language, onLanguageChange, t, type Language } from './i18n';
import { initials } from './initials';
import { label } from './labels';
import { entryName } from './track-labels';
import { localized, nameLanguage, useGameNames } from './game-names';

// 语言通知时旧名单还在。仅记录可见选中行的位置，用户已滚到其他分组时不拉回。
export function useRosterLanguage(list: RefObject<HTMLDivElement | null>) {
  const revision = useGameNames();
  const offset = useRef<number | null>(null);
  // 鼠标移近或滚动名单时短暂显示首字母索引，拖动系统滚动条时也可定位。
  useLayoutEffect(() => {
    const box = list.current!;
    let timer: number | undefined;
    function scrolling() {
      box.dataset.scrolling = '';
      clearTimeout(timer);
      timer = window.setTimeout(() => delete box.dataset.scrolling, 650);
    }
    box.addEventListener('scroll', scrolling, { passive: true });
    return () => {
      clearTimeout(timer);
      delete box.dataset.scrolling;
      box.removeEventListener('scroll', scrolling);
    };
  }, [list]);
  useLayoutEffect(() => {
    const box = list.current!;
    return onLanguageChange(() => {
      const row = box.querySelector<HTMLElement>('.roster-item.active');
      if (!row || !box.clientHeight) return;
      const top = row.offsetTop - box.scrollTop;
      if (top < box.clientHeight && top + row.offsetHeight > 0) offset.current = top;
    });
  }, [list]);
  useLayoutEffect(() => {
    if (offset.current === null) return;
    const box = list.current!;
    const row = box.querySelector<HTMLElement>('.roster-item.active');
    if (row) {
      // 分类按钮换行可能压缩名单高度，原来贴底的行要完整留在新视口内。
      const top = Math.min(offset.current, box.clientHeight - row.offsetHeight);
      box.scrollTop = row.offsetTop - top;
    }
    offset.current = null;
  }, [list, revision]);
  return { lang: language(), revision };
}

function mapNumber(entry: Entry, lang: Language) {
  return label('map_number', lang) + ' ' + (entry.number ?? entry.id.slice(4));
}

// 仅在展示时选择语言。来源记录和任务中的 id、编号、名称保持原样。
export function rosterName(entry: Entry, lang: Language = language()) {
  if (entry.group === 'map' && entry.number === 0) return label('common_map', lang);
  const data = localized(entry.localized, nameLanguage(lang));
  if (data?.name) return data.name + (entry.special ? ' · ' + label('classic', lang) : '');
  if (nameLanguage(lang) === 'audio' || entry.localized || lang !== 'en') return entryName(entry);
  if (has('gameNames') && !entry.name_en) return entryName(entry);
  if (entry.group === 'map') {
    return entry.name_en || latinText(entry.name) || mapNumber(entry, lang);
  }
  if (entry.group !== 'champion') return entryName(entry);
  const name = entry.name_en || entry.prime_alias || entry.id;
  return entry.special ? name + ' · ' + label('classic', lang) : name;
}

export function rosterTitle(entry: Entry, lang: Language = language()) {
  if (entry.group !== 'item' && (entry.localized || nameLanguage(lang) === 'audio')) {
    const data = localized(entry.localized, nameLanguage(lang));
    return data ? data.title : entry.title;
  }
  if (lang === 'zh' || entry.group === 'item') return entry.title;
  if (entry.group === 'champion') return entry.title_en || (has('gameNames') ? entry.title : undefined);
  const mode = entry.title_en || latinText(entry.title);
  return mode && mode !== rosterName(entry, lang) ? mode : undefined;
}

export function rosterSubtitle(entry: Entry, lang: Language = language()) {
  if (entry.group === 'map') {
    const map = mapNumber(entry, lang);
    return [map !== rosterName(entry, lang) && map, rosterTitle(entry, lang)].filter(Boolean).join(' · ');
  }
  if (entry.group === 'item') {
    if (entry.id === 'items') return t('含未识别的事件', 'Includes unmatched events');
    return entry.hint ? t('编号线索 · ID ', 'ID hint · ') + entry.number : entry.title;
  }
  if (lang === 'en') return rosterTitle(entry, lang);
  return rosterName(entry, lang) === entry.id ? '' : entry.id;
}

export function rosterLetter(entry: Entry, lang: Language) {
  if (entry.group === 'map') return 'map';
  const display = rosterName(entry, lang);
  if (/^[a-z]/i.test(display)) return display[0].toUpperCase();
  const alias = entry.prime_alias || entry.id;
  if (nameLanguage(lang) === 'audio' && display !== entry.localized?.zh?.name) return alias[0].toUpperCase();
  return (initials[alias] || alias)[0].toUpperCase();
}

export function compareRosterEntries(a: Entry, b: Entry, lang: Language) {
  if (a.group === 'map' || b.group === 'map') {
    return Number(a.group === 'map') - Number(b.group === 'map') || (a.number ?? 0) - (b.number ?? 0);
  }
  return (
    rosterLetter(a, lang).localeCompare(rosterLetter(b, lang), 'en') ||
    rosterName(a, lang).localeCompare(rosterName(b, lang), lang === 'zh' ? 'zh-CN' : 'en')
  );
}
