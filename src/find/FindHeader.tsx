import type { Details } from '../../contract/v1';
import { gameLocales, nameLanguage } from '../shared/game-names';
import { Icon } from '../shared/Icon';
import { DropdownLabel } from '../shared/DropdownLabel';
import { t, useLanguage } from '../shared/i18n';
import { label } from '../shared/labels';
import { nameOf } from '../skins/skin-model';
import { rosterName, rosterSubtitle } from '../shared/roster';
import { createRoot } from 'react-dom/client';
import { Portrait } from '../shared/Portrait';
import { Segments } from '../shared/Segments';
import { Filters } from './Filters';
import { QueryInput } from './QueryInput';
import type { filterResults, Selection } from './filter-results';
import type { CatalogEntry } from './FindRoster';
import { types } from '../shared/track-types';
import { typeLabel } from './SoundType';
import { openPanel, useMobileFind } from './MobileFind';

type Props = {
  filters: ReturnType<typeof filterResults>['props'];
  entry: CatalogEntry;
  skins: Details['skins'];
  abilities: Details['abilities'];
  ability_names?: Details['ability_names'];
  classic?: CatalogEntry;
  selection?: Map<string, number[]>;
  mixed: boolean;
  busy: boolean;
  pending: boolean;
  onSkins(): void;
  onApply(next: Partial<Selection>): void;
  onQuery(query: string): void;
  onView(view: string): void;
};

function Header({
  filters,
  entry,
  skins,
  abilities,
  ability_names,
  selection,
  classic,
  mixed,
  busy,
  pending,
  onSkins,
  onApply,
  onQuery,
  onView,
}: Props) {
  const lang = useLanguage();
  const mobile = useMobileFind();
  const name = rosterName(entry, lang);
  const suffix = ' · ' + label('classic');
  const shortName = mobile && entry.special && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
  const subtitle = rosterSubtitle(entry, lang);
  const { numbers, tracks, lobbyTracks, q, view, type } = filters.m;
  const skin = skins.find((s) => s.skin === numbers[0]);
  const locales = gameLocales();
  const partial =
    !busy &&
    locales?.[lang] &&
    locales.source !== locales[lang] &&
    nameLanguage() !== 'audio' &&
    (skins.some((s) => s.skin && !s.localized?.[lang]?.name) ||
      Object.keys(abilities).some((key) => !ability_names?.[lang]?.[key]));
  const text =
    numbers.length > 1
      ? !selection && numbers.length === skins.length
        ? t('全部皮肤', 'All skins')
        : t(`已选 ${numbers.length} 款`, `${numbers.length} skins selected`)
      : skin
        ? skin.skin + ' · ' + nameOf(skin)
        : '';
  const mode = !selection
    ? ''
    : mixed
      ? t('普通 + 经典', 'Both modes')
      : label(selection.has(entry.id) ? 'ordinary' : 'classic');
  const skinDetail =
    mode || (mobile ? undefined : classic ? t('含经典', 'Incl. Classic') : '(' + skins.length + ')');
  const placeholder =
    entry.group === 'item'
      ? t('搜装备名称、装备 ID、事件或媒体 ID', 'Item name, ID, event or media ID')
      : entry.group === 'champion'
        ? t('搜技能、动作、关联对象或媒体 ID', 'Ability, action, target or media ID')
        : t('搜分类、事件或媒体 ID', 'Category, event or media ID');
  const present = types.filter(
    (k) => k === 'ALL' || tracks.some((t) => t.type === k) || lobbyTracks.some((t) => t.type === k),
  );
  const views = (
    <div className="seg" id="views" inert={pending}>
      <Segments
        options={[
          ['events', mobile ? t('事件', 'Events') : t('按事件', 'Events')],
          ['media', mobile ? t('媒体', 'Media') : t('按媒体', 'Media')],
        ]}
        value={view}
        attribute="view"
        onChange={onView}
      />
    </div>
  );
  const audioTypes = (
    <div className="seg" id="types" hidden={present.length < 3 && !present.includes('MUS')}>
      <Segments
        options={present.map((key) => [key, typeLabel(key)] as const)}
        value={type}
        attribute="type"
        onChange={(key) => {
          if (key !== type || key === 'MUS') onApply({ type: key });
        }}
      />
    </div>
  );
  const panel = (
    <div id="filters" inert={pending}>
      <Filters {...filters} mobile={mobile} apply={onApply} />
    </div>
  );
  const identity = (
    <>
      <Portrait entry={entry} size={mobile ? 28 : 36} />
      <span className="object-title">
        <b title={name}>{mobile ? <span key={shortName}>{shortName}</span> : shortName}</b>
        {mobile && entry.special ? (
          <small className="classic-mode">{label('classic')}</small>
        ) : (
          subtitle && <small title={subtitle}>{subtitle}</small>
        )}
      </span>
    </>
  );
  return (
    <>
      <div className="hero-row">
        <div className="hero-id" id="hero">
          {mobile ? (
            <button
              id="open-roster"
              aria-label={t('切换对象', 'Choose an entry') + ' · ' + name}
              aria-haspopup="dialog"
              aria-controls="roster-dialog"
              onClick={() => openPanel('roster-dialog')}
            >
              {identity}
              <Icon name="chevronDown" />
            </button>
          ) : (
            identity
          )}
          {skin || classic ? (
            <button
              className="skin-inline-btn dropdown-button"
              id="skin"
              data-tip={t('选择皮肤', 'Choose skins')}
              aria-label={[t('选择皮肤', 'Choose skins'), text, mode].filter(Boolean).join(' · ')}
              onClick={onSkins}
            >
              <DropdownLabel title={text} detail={skinDetail}>
                {mobile && skin && numbers.length === 1 ? nameOf(skin) : text || t('选择皮肤', 'Choose skins')}
              </DropdownLabel>
            </button>
          ) : entry.group === 'champion' && busy ? (
            <span className="skin-loading" />
          ) : null}
        </div>
        {!mobile && views}
      </div>
      {partial && (
        <small className="names-note">
          {t(
            '部分皮肤或技能缺少译名，已保留原名。',
            'Some skins or abilities lack translations. Original names are shown.',
          )}
        </small>
      )}
      <div className="filter-bar" inert={pending}>
        <QueryInput
          className="input"
          type="search"
          id="search"
          placeholder={placeholder}
          aria-label={t('搜索当前对象', 'Search this entry')}
          title={placeholder}
          value={q}
          onQuery={onQuery}
        />
        {mobile ? panel : audioTypes}
      </div>
      {mobile ? (
        <div className="mobile-views" inert={pending}>
          {audioTypes}
          {views}
        </div>
      ) : (
        panel
      )}
    </>
  );
}

const root = createRoot(document.querySelector('#find .mid-hero-hd')!);
export function renderHeader(props?: Props) {
  root.render(props ? <Header {...props} /> : null);
}
