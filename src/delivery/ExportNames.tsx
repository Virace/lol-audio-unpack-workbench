import { useMemo, useState } from 'react';
import type { SelectionItem } from '../../contract/v1';
import { settings } from '../settings/preferences';
import { localeName } from '../shared/game-locales';
import { gameLocales, type NameLocales } from '../shared/game-names';
import { language, t, useLanguage, type Language } from '../shared/i18n';
import { has } from '../shared/runtime';
import { Segments } from '../shared/Segments';
import './export-names.css';

type Mode = typeof settings.export_names;
type Source = { library: boolean; locales?: NameLocales; audio?: string };

// 选择快照可能包含多个版本。库中缺少资料的条目只能用入库原名，不能借当前游戏补名。
export function exportSource(items: SelectionItem[]): Source {
  const first = items[0];
  if (!first.scope.library) return { library: false, audio: first.scope.locale };
  const names = first.name_locales;
  const uniform =
    names &&
    items.every(
      ({ name_locales: other }) =>
        other && names.source === other.source && names.zh === other.zh && names.en === other.en,
    );
  return { library: true, locales: uniform ? names : undefined };
}

// 导出草稿只保存跟随方式。更改界面语言会使预览失效，不会改写用户的默认设置。
function exportLocales(source: Source) {
  return source.library ? source.locales : gameLocales();
}

export function exportNameOptions(
  source: Source,
  mode: Mode = settings.export_names,
  lang: Language = language(),
) {
  const locales = exportLocales(source);
  const name_language = mode === 'audio' || (locales && !locales[lang]) ? 'audio' : lang;
  return has('gameNames') ? ({ name_language } as const) : {};
}

export function useExportNames(source: Source) {
  const lang = useLanguage();
  const [mode, choose] = useState<Mode>(() => settings.export_names);
  const options = useMemo(() => exportNameOptions(source, mode, lang), [source, mode, lang]);
  return { mode, choose, options };
}

type Props = {
  names: ReturnType<typeof useExportNames>;
  source: Source;
  fallback?: boolean;
  disabled?: boolean;
  organized?: boolean;
};

export function ExportNames({ names, source, disabled, fallback, organized }: Props) {
  const lang = useLanguage();
  if (!has('gameNames')) return null;
  const locales = exportLocales(source);
  const uiLocale = locales?.[lang];
  const ui = localeName(uiLocale || (lang === 'zh' ? 'zh_CN' : 'en_US'));
  const original = locales?.source
    ? localeName(locales.source)
    : source.library
      ? t('库中原名', 'Saved names')
      : t('来源原名', 'Source names');
  // 部分旧记录只标明了原名语言，它与界面一致时无需重复翻译。
  const same = uiLocale
    ? uiLocale === locales?.source
    : lang === 'zh'
      ? locales?.source === 'zh_CN'
      : locales?.source?.startsWith('en_');
  const missing = !!locales && !same && !uiLocale;
  const title = t('导出名称语言', 'Export name language');
  const active = missing ? 'audio' : names.mode;

  let note = '';
  if (locales && !locales.source && !uiLocale) {
    note = t('缺少游戏资料，保留已有名称或编号。', 'Game data is missing. Available names or IDs will be used.');
  } else if (missing) {
    note = source.library
      ? t(`库中没有${ui}资料，使用${original}。`, `No ${ui} names in the library. Using ${original}.`)
      : t(`客户端缺少${ui}资料，使用${original}。`, `No ${ui} names in this client. Using ${original}.`);
  } else if (source.library && !locales && active === 'ui') {
    note = t('库中缺少译名的条目保留原名。', 'Tracks without a saved translation keep their original names.');
  } else if (
    active === 'audio' &&
    source.audio &&
    locales?.source &&
    source.audio !== locales.source &&
    !(source.audio.startsWith('en_') && locales.source.startsWith('en_'))
  ) {
    note = t(
      `缺少 ${source.audio} 对应资料，使用${original}（${locales.source}）。`,
      `No names available for ${source.audio}. Using ${original} (${locales.source}).`,
    );
  } else if (fallback && !same) {
    note = t(
      '部分名称缺少对应译名，已保留原名。',
      'Some translations are missing. Those names keep their original text.',
    );
  }
  return (
    <div className="export-names">
      <div className="line wrap space">
        <span>{title}</span>
        {same ? (
          <strong>{ui}</strong>
        ) : (
          <div className="seg" role="group" aria-label={title}>
            <Segments<Mode>
              options={[
                ['ui', ui],
                ['audio', original],
              ]}
              value={active}
              onChange={names.choose}
              isDisabled={(mode) => !!disabled || (mode === 'ui' && missing)}
            />
          </div>
        )}
      </div>
      {note && (
        <small className="export-name-note" role="status">
          {note}
        </small>
      )}
      {!same && (
        <small>
          {organized === false
            ? t(
                '平铺时只影响多个英雄的大厅文件名前缀，动作标签跟随界面。',
                'Flat exports use these names only for lobby files from multiple champions. Action labels follow the interface.',
              )
            : t(
                '只影响本次导出的游戏名称，动作标签跟随界面。',
                'Applies to game names in this export only. Action labels follow the interface.',
              )}
        </small>
      )}
    </div>
  );
}
