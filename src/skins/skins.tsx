import { useEffect, useMemo, useRef, useState } from 'react';
import { t, useLanguage } from '../shared/i18n';
import { has } from '../shared/runtime';
import { Locked } from '../shared/Locked';
import { Icon } from '../shared/Icon';
import { settings } from '../settings/preferences';
import { rosterName } from '../shared/roster';
import type { SearchEntry } from '../shared/hero-search';
import { SkinGallery } from './SkinGallery';
import type { SourceScope } from '../../contract/v1/operations';
import { closeDialog, DialogFooter, dialogSignal, showDialog } from '../shared/dialog';
import { HiddenSkins, SkinOption, useSkinList } from './SkinRows';
import { reviewFor, useReview, type SkinReview } from './skin-session';
import { ReviewFeedback } from './SkinFeedback';
import {
  prepareSkins,
  selectedSkins,
  skinRows,
  type Family,
  type Side,
  type Skin,
  type SkinRow,
  type SkinSelection,
} from './skin-model';

type Scope = SourceScope & { champion: string };
type Model = {
  scope: SourceScope & { champion?: string };
  skins: Skin[];
  numbers: number[];
  signal: AbortSignal;
  entry: SearchEntry;
};
type Apply = (selection: SkinSelection) => void;
type Selection = { selected: SkinSelection; signal: AbortSignal; scope: Scope; entry: SearchEntry };
type FamilyOptions = Selection & { classic: string; known?: Side };
type MusicOptions = Selection & { ordinary: Side; classic?: Side };
type PickerOptions = {
  scope: SourceScope;
  entry: SearchEntry;
  signal: AbortSignal;
  batch: boolean;
  classic: boolean;
  music: boolean;
  apply: Apply;
  selected: SkinSelection;
  base?: Family;
  review?: SkinReview;
};

export function chooseSkin(model: Model, apply: (numbers: number[]) => void) {
  const alias = model.scope.champion;
  if (!alias) return Promise.resolve();
  return choose({
    scope: model.scope,
    entry: model.entry,
    signal: model.signal,
    batch: false,
    classic: false,
    music: false,
    selected: new Map([[alias, model.numbers]]),
    base: { ordinary: { alias, skins: model.skins, special: model.entry.special } },
    review: has('sharing') ? reviewFor(model.scope, alias) : undefined,
    apply: (result) => {
      const numbers = result.get(alias);
      if (numbers) apply(numbers);
    },
  });
}

export function chooseBatchSkin(options: Selection, apply: Apply, immutable: boolean) {
  return choose({
    ...options,
    batch: true,
    classic: false,
    music: false,
    review: reviewFor(options.scope, options.scope.champion, undefined, {
      immutable,
      special: options.entry.special,
    }),
    apply,
  });
}

export function chooseFamily(
  { scope, entry, classic, selected, signal, known }: FamilyOptions,
  apply: Apply,
  batch = false,
) {
  if (!has('family') || !has('multiSkin')) return Promise.resolve();
  const ordinary = scope.champion;
  // 只把当前模式已经拿到的名单交给选择器，不按序号推断跨模式对应关系。
  const base = known?.skins.length
    ? {
        ordinary: known.alias === ordinary ? known : { alias: ordinary, skins: [] },
        classic: known.alias === classic ? known : { alias: classic, skins: [] },
      }
    : undefined;
  return choose({
    scope,
    entry,
    signal,
    batch,
    classic: true,
    music: false,
    apply,
    selected,
    base,
    review: reviewFor(scope, ordinary, classic),
  });
}

// 只展示命中的皮肤，不为音乐列表再次查询整套语音、音效和共享关系。
export function chooseMusic({ scope, entry, ordinary, classic, selected, signal }: MusicOptions, apply: Apply) {
  return choose({
    scope,
    entry,
    signal,
    batch: true,
    classic: false,
    music: true,
    apply,
    selected,
    base: { ordinary, classic },
  });
}

function check(options: PickerOptions, retry = false) {
  const { review, base, signal } = options;
  if (!review) return;
  // 关闭弹窗只解绑当前显示。仍在检索的英雄持有自己的核对任务。
  const owner = AbortSignal.any([signal, dialogSignal()]);
  return review.read(owner, base?.ordinary, retry).catch(() => {
    // 失败留在名单中，原始选项和勾选仍可使用。
  });
}

async function choose(options: PickerOptions) {
  if (options.signal.aborted) return;
  const dialog = showDialog(
    () =>
      rosterName(options.entry) +
      ' · ' +
      (options.music ? t('选择有音乐的皮肤', 'Choose skins with music') : t('选择皮肤', 'Choose skins')),
    <SkinPicker {...options} />,
  );
  if (matchMedia('(min-width: 680px) and (pointer: fine) and (not (any-pointer: coarse))').matches)
    dialog.querySelector<HTMLInputElement>('#skin-search')?.focus();
  else dialog.focus({ preventScroll: true });
  await check(options);
}

// 触屏开始原生横滚时会先派发 pointercancel，惯性滑动期间继续推迟筛选。
function useBrowsingReview(review?: SkinReview) {
  const snapshot = useReview(review);
  const [held, hold] = useState<typeof snapshot>();
  const timer = useRef<number>(undefined);
  function settle() {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => hold(undefined), 180);
  }
  useEffect(() => {
    if (!held) return;
    window.addEventListener('pointerup', settle);
    window.addEventListener('pointercancel', settle);
    window.addEventListener('blur', settle);
    return () => {
      window.removeEventListener('pointerup', settle);
      window.removeEventListener('pointercancel', settle);
      window.removeEventListener('blur', settle);
      clearTimeout(timer.current);
    };
  }, [held]);
  function pause() {
    if (held || snapshot.phase === 'loading') {
      clearTimeout(timer.current);
      hold(held ?? snapshot);
    }
  }
  return {
    state: held ?? snapshot,
    pause,
    scrolling() {
      if (held || snapshot.phase === 'loading') {
        pause();
        settle();
      }
    },
  };
}

function SkinPicker(options: PickerOptions) {
  const { scope, entry, signal, batch, classic, music, apply, selected, base, review } = options;
  const lang = useLanguage();
  const art = has('skinArt') && !!(scope.client || scope.source_ref);
  const preview = settings.skin_preview === false ? 'full' : (settings.skin_preview_art ?? 'loading');
  const canSelectMany = has('multiSkin');
  const [editing, setEditing] = useState(false);
  const multiple = canSelectMany && (batch || editing);
  const sharing = !music && (classic || has('sharing'));
  const { state, pause, scrolling } = useBrowsingReview(review);
  const family = state.family ?? base;
  const data = useMemo(() => family && prepareSkins(family, selected, music), [family, selected, music]);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState(() =>
    classic && base && !state.family
      ? base.ordinary.skins.length
        ? base.ordinary.alias
        : base.classic!.alias
      : '',
  );
  // 仅查找在核对完成后自动筛选。显式取消仅影响本次弹窗，批量仍沿用打开时的状态。
  const [filterChoice, setOnly] = useState<boolean | undefined>(() =>
    batch ? !!data?.independent && state.phase === 'ready' : undefined,
  );
  const only = filterChoice ?? (!!data?.independent && state.phase === 'ready');
  const [collapse, setCollapse] = useState(batch && state.phase === 'ready');
  const [expanded, setExpanded] = useState(() => data?.expanded ?? new Map<number, boolean>());
  const [edits, setEdits] = useState(new Map<number, boolean>());
  const [cleared, setCleared] = useState(false);
  const filter = useRef<HTMLInputElement>(null);
  const list = useSkinList(!art && state.phase === 'loading');

  const picks = useMemo(() => {
    const ids = new Set<number>(cleared ? [] : data?.initial);
    for (const [id, checked] of edits) {
      if (checked) ids.add(id);
      else ids.delete(id);
    }
    return ids;
  }, [data, edits, cleared]);

  const rows = useMemo(
    () =>
      data
        ? skinRows(
            data.groups,
            mode,
            query.trim().toLowerCase(),
            only,
            collapse,
            expanded,
            batch ? undefined : new Set([...data.initial, ...picks]),
          )
        : [],
    [data, mode, query, only, collapse, expanded, lang, batch, picks],
  );
  const visible = new Set(rows.flatMap((row) => row.items.map((s) => s.id)));
  const all = visible.size > 0 && [...visible].every((id) => picks.has(id));
  const hidden =
    data?.groups
      .map((group) => group.variants.filter((s) => picks.has(s.id) && !visible.has(s.id)))
      .filter((items) => items.length) ?? [];
  const picked = data?.groups.filter((group) => group.variants.some((s) => picks.has(s.id))).length ?? 0;
  const shown = data?.groups.filter((group) => group.variants.some((s) => visible.has(s.id))).length ?? 0;
  const status =
    data &&
    t(
      `显示 ${shown} / ${data.groups.length} 款 · 已选 ${picked}`,
      `Showing ${shown} of ${data.groups.length} · ${picked} selected`,
    );
  const checking = state.phase === 'loading' || state.phase === 'idle';
  const feedback = review && (state.phase !== 'ready' || (batch && sharing)) && (
    <ReviewFeedback state={state} listed={!!data} classic={classic} retry={() => void check(options, true)} />
  );

  function commit(ids: Set<number>) {
    if (!data || signal.aborted || !ids.size) return;
    const dialog = dialogSignal();
    try {
      // 音乐列表不包含其他类型的款式。原样应用时保留其他类型下的选择。
      if (
        ((!batch && (!classic || state.family)) || (music && ids === picks)) &&
        ids.size === data.initial.size &&
        [...ids].every((id) => data.initial.has(id))
      )
        return;
      const result = selectedSkins(data.family, ids, batch && !music);
      if (classic && !state.family && ids === picks && !cleared) {
        for (const side of [data.family.ordinary, data.family.classic]) {
          if (side && !side.skins.length && selected.has(side.alias))
            result.set(side.alias, selected.get(side.alias)!);
        }
      }
      // 目标封面在弹窗释放大图之前接管正在进行的加载。
      apply(result);
    } finally {
      if (!dialog.aborted) closeDialog();
    }
  }

  function toggle(ids: Iterable<number>, checked: boolean) {
    setEdits((previous) => {
      const next = new Map(previous);
      for (const id of ids) next.set(id, checked);
      return next;
    });
  }

  function activate(row: SkinRow) {
    const ids = row.items.map((s) => s.id);
    if (!batch && multiple) {
      const checked = ids.every((id) => picks.has(id));
      if (checked || !row.unavailable) toggle(ids, !checked);
    } else if (!row.unavailable) commit(new Set(ids));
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
          <button
            className="btn btn-ghost btn-sm"
            id="skin-none"
            onClick={() => {
              setEdits(new Map());
              setCleared(true);
            }}
          >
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
    batch,
    activate,
    fold: (id: number, open: boolean) => setExpanded((previous) => new Map(previous).set(id, open)),
  };

  return (
    <>
      <div className={art || !batch ? 'skin-toolbar' : 'skin-filters'} data-find={!batch || undefined}>
        <input
          className="input"
          type="search"
          placeholder={t('皮肤名、序号或完整 ID', 'Name, number or ID')}
          aria-label={t('搜索皮肤', 'Search skins')}
          id="skin-search"
          ref={filter}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            resetRows();
          }}
        />
        {!has('setup') && !music && !sharing && <Locked label={t('仅独立音频', 'Unique audio only')} />}
        {sharing && (
          <div className="line wrap">
            {classic && (
              <select
                id="skin-mode"
                className="input"
                aria-label={t('筛选模式', 'Filter by mode')}
                disabled={!state.family}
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
            <label className="line skin-independent">
              {!batch && checking && (
                <span className="skin-checking" aria-hidden="true">
                  <Icon name="spinner" />
                </span>
              )}
              <input
                id="independent-only"
                type="checkbox"
                hidden={!batch && checking}
                disabled={!data?.independent}
                checked={only}
                onChange={(event) => {
                  setOnly(event.currentTarget.checked);
                  resetRows();
                }}
              />
              {batch ? t('仅原皮和独立音频', 'Base & unique audio only') : t('仅独立音频', 'Unique audio only')}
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
      {data && (batch || !checking) && feedback}
      {batch && !art && controls}
      {multiple && (
        <HiddenSkins
          items={hidden}
          classic={!!data?.family.classic}
          remove={(id) => toggle([id], false)}
          focusFilter={() =>
            (matchMedia('(pointer: fine)').matches ? filter.current : list.current)?.focus({ preventScroll: true })
          }
        />
      )}
      <div
        id="skin-list"
        ref={list}
        tabIndex={-1}
        data-find={!batch || undefined}
        onPointerDownCapture={batch ? undefined : pause}
        onScrollCapture={batch ? undefined : scrolling}
        className={art ? 'skin-gallery' : undefined}
        data-preview={art ? preview : undefined}
      >
        {!data && feedback}
        {data &&
          (!rows.length ? (
            <div className="skin-empty">
              {t('无匹配皮肤', 'No matching skins')}
              {!batch && query && (
                <button className="btn btn-sec" onClick={() => setQuery('')}>
                  {t('清除搜索', 'Clear search')}
                </button>
              )}
            </div>
          ) : art ? (
            <SkinGallery
              {...selection}
              preview={preview}
              initial={data.initial}
              hero={rosterName(entry)}
              scope={scope}
              signal={signal}
              rows={rows}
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
        {!batch ? (
          <div className="skin-find-actions">
            {multiple ? (
              <>
                {review && (
                  <div className="skin-multi-status">
                    {data && checking ? (
                      feedback
                    ) : (
                      <span className="muted" role="status">
                        {status}
                      </span>
                    )}
                  </div>
                )}
                <button
                  className="btn btn-ghost"
                  id="skin-cancel-multi"
                  onClick={() => {
                    setEdits(new Map());
                    setEditing(false);
                  }}
                >
                  {t('取消多选', 'Cancel selection')}
                </button>
                <button
                  className="btn btn-primary"
                  id="skin-apply"
                  disabled={!picks.size}
                  onClick={() => commit(picks)}
                >
                  {t(`应用选择（${picked}）`, `Apply (${picked})`)}
                </button>
              </>
            ) : (
              <>
                {data && checking && feedback ? (
                  feedback
                ) : (
                  <span className="muted" id="skin-count" role="status">
                    {data && t(`${shown} / ${data.groups.length} 款`, `${shown} of ${data.groups.length} skins`)}
                  </span>
                )}
                {canSelectMany && (
                  <button
                    className="btn btn-sec"
                    id="skin-multi"
                    disabled={!data}
                    onClick={() => setEditing(true)}
                  >
                    <Icon name="layers" />
                    {picked > 1 ? t('编辑多选', 'Edit selection') : t('多选', 'Select multiple')}
                  </button>
                )}
                {!has('setup') && !canSelectMany && (
                  <Locked className="btn btn-sec" label={t('多选皮肤', 'Select multiple skins')} />
                )}
              </>
            )}
          </div>
        ) : art ? (
          controls
        ) : (
          <small>
            {multiple
              ? t('点名称只选该款，多选后应用', 'Click a name for one skin, or check several and apply.')
              : t('点名称查看这款皮肤的声音', 'Click a name to browse that skin.')}
          </small>
        )}
        {batch && !has('setup') && !multiple && (
          <Locked className="btn btn-sec" label={t('多选皮肤', 'Select multiple skins')} />
        )}
        {batch && multiple && (
          <button className="btn btn-primary" id="skin-apply" disabled={!picks.size} onClick={() => commit(picks)}>
            {t('应用选择', 'Apply')}
          </button>
        )}
      </DialogFooter>
    </>
  );
}
