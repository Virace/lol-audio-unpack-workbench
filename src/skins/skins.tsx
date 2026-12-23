import { useEffect, useMemo, useRef, useState } from 'react';
import { t, useLanguage } from '../shared/i18n';
import { operations } from '../shared/operations';
import { has } from '../shared/runtime';
import { Locked } from '../shared/Locked';
import { settings } from '../settings/preferences';
import { rosterName } from '../shared/roster';
import type { SearchEntry } from '../shared/hero-search';
import { SkinGallery } from './SkinGallery';
import type { SourceScope } from '../../contract/v1/operations';
import { closeDialog, DialogFooter, problem, showDialog } from '../shared/dialog';
import { HiddenSkins, SkinOption } from './SkinRows';
import {
  prepareSkins,
  selectedSkins,
  skinRows,
  type Family,
  type Sharing,
  type Side,
  type Skin,
  type SkinSelection,
} from './skin-model';

type Scope = SourceScope & { champion: string };
type Model = {
  scope: SourceScope & { champion?: string };
  skins: Skin[];
  numbers: number[];
  signal: AbortSignal;
  entry: SearchEntry;
  sharing?: Sharing | null;
};
type Apply = (selection: SkinSelection) => void;
type Selection = { selected: SkinSelection; signal: AbortSignal; scope: Scope; entry: SearchEntry };
type FamilyOptions = Selection & { classic: string };
type MusicOptions = Selection & { ordinary: Side; classic?: Side };
type PickerOptions = {
  scope: SourceScope;
  entry: SearchEntry;
  signal: AbortSignal;
  batch: boolean;
  classic: boolean;
  music: boolean;
  apply: Apply;
};
type Load = () => Family | Promise<Family>;
type Prepared = ReturnType<typeof prepareSkins>;

// 原皮首次翻页或打开选择器时才核对共享关系，避免浏览名单时逐个读取英雄包。
export async function loadSkinSharing(model: Model) {
  if (has('sharing') && !model.sharing)
    model.sharing = await operations.skinSharing(model.scope, model.signal).catch(() => null);
  return model.sharing;
}

export function chooseSkin(model: Model, apply: (numbers: number[]) => void, batch = false) {
  const alias = model.scope.champion;
  if (!alias) return Promise.resolve();
  const selected: SkinSelection = new Map([[alias, model.numbers]]);
  return choose(
    {
      scope: model.scope,
      entry: model.entry,
      signal: model.signal,
      batch,
      classic: false,
      music: false,
      apply: (result) => {
        const numbers = result.get(alias);
        if (numbers) apply(numbers);
      },
    },
    selected,
    async () => {
      // 资料不完整仍允许按原始名单选择，未核实的音频不标记为共用。
      await loadSkinSharing(model);
      return { ordinary: { alias, skins: model.skins, sharing: model.sharing, special: model.entry?.special } };
    },
  );
}

export function chooseFamily(
  { scope, entry, classic, selected, signal }: FamilyOptions,
  apply: Apply,
  batch = false,
) {
  if (!has('family') || !has('multiSkin')) return Promise.resolve();
  return choose({ scope, entry, signal, batch, classic: true, music: false, apply }, selected, () =>
    operations.skinFamily({ ...scope, classic }, signal),
  );
}

// 只展示命中的皮肤，不为音乐列表再次查询整套语音、音效和共享关系。
export function chooseMusic({ scope, entry, ordinary, classic, selected, signal }: MusicOptions, apply: Apply) {
  return choose({ scope, entry, signal, batch: true, classic: false, music: true, apply }, selected, () => ({
    ordinary,
    classic,
  }));
}

async function choose(options: PickerOptions, selected: SkinSelection, load: Load) {
  if (options.signal.aborted) return;
  const request = Promise.resolve()
    .then(load)
    .then((family) => prepareSkins(family, selected, options.music));
  const dialog = showDialog(
    () =>
      rosterName(options.entry) +
      ' · ' +
      (options.music ? t('选择有音乐的皮肤', 'Choose skins with music') : t('选择皮肤', 'Choose skins')),
    <SkinPicker {...options} request={request} />,
  );
  dialog.querySelector<HTMLInputElement>('#skin-search')?.focus();
  // 调用方等待加载完成。只由仍挂载的选择器显示错误，关闭或切源后不影响新弹窗。
  await request.catch(() => undefined);
}

function SkinPicker({
  scope,
  entry,
  signal,
  batch,
  classic,
  music,
  apply,
  request,
}: PickerOptions & { request: Promise<Prepared> }) {
  const lang = useLanguage();
  const art = has('skinArt') && !!(scope.client || scope.source_ref);
  const preview = settings.skin_preview === false ? 'full' : (settings.skin_preview_art ?? 'loading');
  const multiple = has('multiSkin');
  const sharing = !music && (classic || has('sharing'));
  const [data, setData] = useState<Prepared>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('');
  const [only, setOnly] = useState(false);
  const [collapse, setCollapse] = useState(true);
  const [expanded, setExpanded] = useState(new Map<number, boolean>());
  const [picks, setPicks] = useState(new Set<number>());
  const filter = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    request.then(
      (result) => {
        if (!active || signal.aborted) return;
        setData(result);
        // 再次打开已选的共用款式时，让主图能直接定位到它。
        const selectedGroups = result.groups.filter((group) =>
          group.variants.some((s) => result.initial.has(s.id)),
        );
        const selectedShared =
          art &&
          selectedGroups.length === 1 &&
          selectedGroups[0].variants.every((s) => s.skin !== 0 && !s.types?.length);
        setOnly(result.independent && !selectedShared);
        setPicks(result.initial);
        setExpanded(result.expanded);
      },
      (error) => {
        if (!active || signal.aborted) return;
        setFailed(true);
        problem(error);
      },
    );
    return () => {
      active = false;
    };
  }, [request, signal, art]);

  const rows = useMemo(
    () => (data ? skinRows(data.groups, mode, query.trim().toLowerCase(), only, collapse, expanded) : []),
    [data, mode, query, only, collapse, expanded, lang],
  );
  const visible = new Set(rows.flatMap((row) => row.items.map((s) => s.id)));
  const all = visible.size > 0 && [...visible].every((id) => picks.has(id));
  const hidden =
    data?.groups
      .map((group) => group.variants.filter((s) => picks.has(s.id) && !visible.has(s.id)))
      .filter((items) => items.length) ?? [];
  const picked = data?.groups.filter((group) => group.variants.some((s) => picks.has(s.id))).length;
  const shown = rows.filter((row) => !row.modeRow).length;
  const status = data
    ? t(
        `显示 ${shown} / ${data.groups.length} 款 · 已选 ${picked}`,
        `Showing ${shown} of ${data.groups.length} · ${picked} selected`,
      )
    : failed
      ? t('无法核对两种模式的皮肤', 'Could not compare skins across modes.')
      : classic
        ? t('正在核对两种模式的声音…', 'Comparing audio across modes…')
        : sharing
          ? t('正在查找独立音频…', 'Looking for unique audio…')
          : t('正在读取皮肤…', 'Loading skins…');

  function commit(ids: Set<number>) {
    if (!data || signal.aborted || !ids.size) return;
    closeDialog();
    // 音乐列表不包含其他类型的款式。原样应用时保留其他类型下的选择。
    if (music && ids === picks && ids.size === data.initial.size && [...ids].every((id) => data.initial.has(id)))
      return;
    apply(selectedSkins(data.family, ids, batch && classic));
  }

  function toggle(ids: Iterable<number>, checked: boolean) {
    setPicks((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function resetRows() {
    setExpanded(new Map());
    if (list.current) list.current.scrollTop = 0;
  }

  const controls = (
    <div className="line space wrap skin-counts">
      <span className="muted" id="skin-count" role="status">
        {status}
      </span>
      {multiple && (
        <div className="line">
          <button
            className="btn btn-sec btn-sm"
            id="skin-all"
            disabled={!visible.size}
            onClick={() => toggle(visible, !all)}
          >
            {all ? t('取消当前', 'Deselect visible') : t('全选当前', 'Select visible')}
          </button>
          <button className="btn btn-ghost btn-sm" id="skin-none" onClick={() => setPicks(new Set())}>
            {t('清空', 'Clear')}
          </button>
        </div>
      )}
    </div>
  );
  const selection = {
    picks,
    multiple,
    sharing,
    toggle,
    commit,
    fold: (id: number, open: boolean) => setExpanded((previous) => new Map(previous).set(id, open)),
  };

  return (
    <>
      <div className={art ? 'skin-toolbar' : 'skin-filters'}>
        <input
          className="input"
          type="search"
          placeholder={t('皮肤名、序号或完整 ID', 'Skin name, number or full ID')}
          aria-label={t('搜索皮肤', 'Search skins')}
          id="skin-search"
          ref={filter}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            resetRows();
          }}
        />
        {!has('setup') && !music && !sharing && (
          <Locked label={t('仅原皮和独立音频', 'Base & unique audio only')} />
        )}
        {sharing && (
          <div className="line wrap">
            {classic && (
              <select
                id="skin-mode"
                className="input"
                aria-label={t('筛选模式', 'Filter by mode')}
                disabled={!data}
                value={mode}
                onChange={(event) => {
                  setMode(event.currentTarget.value);
                  resetRows();
                }}
              >
                {data && (
                  <>
                    <option value="">{t('全部模式', 'All modes')}</option>
                    <option value={data.family.ordinary.alias}>{t('普通模式', 'Standard')}</option>
                    <option value={data.family.classic?.alias}>{t('经典模式', 'Classic')}</option>
                  </>
                )}
              </select>
            )}
            <label className="line">
              <input
                id="independent-only"
                type="checkbox"
                disabled={!data?.independent}
                checked={only}
                onChange={(event) => {
                  setOnly(event.currentTarget.checked);
                  resetRows();
                }}
              />
              {t('仅原皮和独立音频', 'Base & unique audio only')}
            </label>
            <label className="line" hidden={only || !data?.shared} id="shared-option">
              <input
                id="collapse-skins"
                type="checkbox"
                checked={collapse}
                onChange={(event) => {
                  setCollapse(event.currentTarget.checked);
                  resetRows();
                }}
              />
              {t('收起重复款式', 'Collapse shared skins')}
            </label>
          </div>
        )}
      </div>
      {!art && controls}
      {multiple && (
        <HiddenSkins
          items={hidden}
          classic={!!data?.family.classic}
          remove={(id) => toggle([id], false)}
          focusFilter={() => filter.current?.focus({ preventScroll: true })}
        />
      )}
      <div
        id="skin-list"
        ref={list}
        className={art ? 'skin-gallery' : undefined}
        data-preview={art ? preview : undefined}
      >
        {data &&
          (!rows.length ? (
            t('无匹配皮肤', 'No matching skins')
          ) : art ? (
            <SkinGallery
              {...selection}
              preview={preview}
              unverified={sharing && !data.independent}
              initial={data.initial}
              hero={rosterName(entry)}
              scope={scope}
              signal={signal}
              rows={rows}
              batch={batch}
              music={music}
            />
          ) : (
            rows.map((row, index) => (
              <SkinOption
                key={(row.modeRow ? 'mode-' : 'skin-') + row.id}
                row={row}
                index={index}
                initial={data.initial}
                {...selection}
              />
            ))
          ))}
      </div>
      <DialogFooter>
        {art ? (
          controls
        ) : (
          <small>
            {!multiple
              ? t('点名称查看这款皮肤的声音', 'Click a name to browse that skin.')
              : data && sharing && !data.independent
                ? t('独立音频未核实，已列出所有款式', 'Showing all skins. Unique audio could not be verified.')
                : batch
                  ? t('点名称只选该款，多选后应用', 'Click a name for one skin, or check several and apply.')
                  : t(
                      '点名称查看声音，勾选多款合并浏览',
                      'Click a name to browse, or check several skins to compare.',
                    )}
          </small>
        )}
        {!has('setup') && !multiple && (
          <Locked className="btn btn-sec" label={t('多选皮肤', 'Select multiple skins')} />
        )}
        {multiple && (
          <button className="btn btn-primary" id="skin-apply" disabled={!picks.size} onClick={() => commit(picks)}>
            {t('应用选择', 'Apply')}
          </button>
        )}
      </DialogFooter>
    </>
  );
}
