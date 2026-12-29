import { useEffect, useMemo, useRef, useState } from 'react';
import type { SourceScope } from '../../contract/v1/operations';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import { Badges, describeRow } from './SkinRows';
import { SkinPicture, skinPictures } from './SkinPicture';
import { SkinStrip } from './SkinStrip';
import { modeName, nameOf, type SkinRow } from './skin-model';
import './skin-gallery.css';

type Props = {
  rows: SkinRow[];
  preview: 'full' | 'loading' | 'tile';
  hero: string;
  scope: SourceScope;
  signal: AbortSignal;
  initial: Set<number>;
  picks: Set<number>;
  batch: boolean;
  music: boolean;
  multiple: boolean;
  toggle: (ids: number[], checked: boolean) => void;
  activate: (row: SkinRow) => void;
  fold: (id: number, open: boolean) => void;
};

function identity(row: SkinRow) {
  return (row.modeRow ? 'mode-' : 'skin-') + row.id;
}

export function SkinArrows({ step, waiting }: { step: (delta: number) => void; waiting?: boolean }) {
  return (
    <>
      <button
        aria-label={t('上一款皮肤', 'Previous skin')}
        aria-disabled={waiting}
        onClick={() => !waiting && step(-1)}
      >
        <Icon name="chevronRight" />
      </button>
      <button
        aria-label={t('下一款皮肤', 'Next skin')}
        aria-disabled={waiting}
        onClick={() => !waiting && step(1)}
      >
        <Icon name="chevronRight" />
      </button>
    </>
  );
}

function caption(row: SkinRow) {
  const skin = row.items[0];
  return row.modeRow ? nameOf(skin) + ' · ' + modeName(skin) : nameOf(skin);
}

function Check({
  row,
  picks,
  toggle,
  large,
}: Pick<Props, 'picks' | 'toggle'> & { row: SkinRow; large?: boolean }) {
  const ids = row.items.map((item) => item.id);
  const checked = ids.every((id) => picks.has(id));
  const partial = !checked && row.items.find((item) => picks.has(item.id));
  const label = caption(row);
  return (
    <label className="skin-check">
      {large &&
        (partial
          ? t('仅选' + modeName(partial), modeName(partial) + ' only')
          : checked
            ? t('已选择', 'Selected')
            : t('选择', 'Select'))}
      <input
        type="checkbox"
        checked={checked}
        disabled={row.unavailable && !checked}
        ref={(box) => {
          if (box) box.indeterminate = !!partial;
        }}
        aria-label={
          (large ? t('勾选当前皮肤', 'Select current skin') : t('勾选皮肤', 'Select skin')) +
          ' ' +
          row.items[0].skin +
          ' ' +
          label
        }
        onChange={(event) => toggle(ids, event.currentTarget.checked)}
      />
    </label>
  );
}

export function SkinGallery({
  rows,
  preview,
  hero,
  scope,
  signal,
  initial,
  picks,
  batch,
  music,
  multiple,
  toggle,
  activate,
  fold,
}: Props) {
  const load = useMemo(() => skinPictures(scope, signal), [scope, signal]);
  const keys = useMemo(() => rows.map(identity), [rows]);
  const [current, setCurrent] = useState(() =>
    identity(rows.find((row) => row.items.some((s) => initial.has(s.id))) ?? rows[0]),
  );
  // 筛选或展开会改变下标。翻页只更新预览，勾选仍以完整皮肤 ID 为准。
  const found = rows.findIndex((row) => identity(row) === current);
  const previousIndex = useRef(0);
  const index = found < 0 ? Math.min(previousIndex.current, rows.length - 1) : found;
  useEffect(() => {
    previousIndex.current = index;
    if (found < 0) setCurrent(identity(rows[index]));
  }, [rows, index, found]);
  const row = rows[index];
  const skin = row.items[0];
  const { info, note } = describeRow(row);
  const slide = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const checked = (item: SkinRow) => item.items.every((s) => picks.has(s.id));
  const applied = (item: SkinRow) =>
    initial.size === item.items.length && item.items.every((s) => initial.has(s.id));
  const selected = checked(row);
  const currentOnly = !multiple && applied(row);
  const select = (at: number) => setCurrent(identity(rows[at]));
  function step(delta: number) {
    select((index + delta + rows.length) % rows.length);
  }

  useEffect(() => {
    const dialog = slide.current!.closest('dialog')!;
    function navigate(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !(event.target instanceof Element)
      )
        return;
      if (
        event.target.closest('select, input[type="range"], .skin-strip, [popover]') ||
        (event.target instanceof HTMLInputElement && event.target.type === 'search' && event.target.value)
      )
        return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowRight' ? 1 : -1);
      }
    }
    dialog.addEventListener('keydown', navigate);
    return () => dialog.removeEventListener('keydown', navigate);
  }, [rows, index]);

  function badges(item: SkinRow) {
    if (music) return <span className="badge b-MUS">{t('音乐', 'Music')}</span>;
    return <Badges row={item} art />;
  }

  function renderCard(at: number, nearby: boolean) {
    const card = rows[at];
    const variant = card.items[0];
    const details = describeRow(card);
    const blocked = card.unavailable && !(multiple && checked(card));
    return (
      <div className="skin-card" key={identity(card)} data-unavailable={card.unavailable || undefined}>
        {nearby && <SkinPicture load={load} variant={variant} art={preview === 'tile' ? 'tile' : 'loading'} />}
        <button
          className="skin-thumb"
          aria-pressed={batch ? at === index : multiple ? checked(card) : undefined}
          aria-current={!batch && !multiple && applied(card) ? 'true' : undefined}
          data-view={at === index || undefined}
          aria-disabled={blocked || undefined}
          data-skin={at}
          title={[caption(card), details.note, details.info].filter(Boolean).join(' · ')}
          onClick={() => {
            if (blocked) return;
            if (batch || multiple) select(at);
            if (!batch) activate(card);
          }}
        >
          <span className="skin-number">#{variant.skin}</span>
          {!batch && multiple && <span className="skin-mark">{checked(card) && <Icon name="check" />}</span>}
          <span className="skin-caption">
            <strong>{caption(card)}</strong>
            <span className="skin-tags">{badges(card)}</span>
          </span>
        </button>
        {batch && multiple && <Check row={card} picks={picks} toggle={toggle} />}
      </div>
    );
  }

  return (
    <>
      <div
        className={'skin-slide' + (preview === 'full' ? ' skin-full' : '')}
        ref={slide}
        data-unavailable={row.unavailable || undefined}
        role="group"
        aria-label={t('皮肤原画', 'Skin artwork')}
        onTouchStart={(event) => {
          gesture.current =
            event.touches.length === 1 && !(event.target as Element).closest('button, label')
              ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
              : null;
        }}
        onTouchCancel={() => (gesture.current = null)}
        onTouchEnd={(event) => {
          if (gesture.current == null) return;
          const dx = event.changedTouches[0].clientX - gesture.current.x;
          const dy = event.changedTouches[0].clientY - gesture.current.y;
          if (Math.abs(dx) > 35 && Math.abs(dx) > 1.25 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
          gesture.current = null;
        }}
      >
        <SkinPicture load={load} variant={skin} art="centered" />
        <div className="skin-copy" aria-live="polite" aria-atomic="true">
          <div className="skin-kicker">
            {hero}　#{skin.skin}
          </div>
          <div
            className={'skin-heading' + (caption(row).length > 10 ? ' skin-long' : '')}
            key={identity(row)}
            title={info}
          >
            {caption(row)}
          </div>
          <div className="skin-tags">{badges(row)}</div>
          {note && (
            <div className="skin-note" title={note}>
              {note}
            </div>
          )}
        </div>
        <div className="skin-actions">
          <button
            className={'btn skin-use' + (!batch && multiple ? ' skin-toggle' : '')}
            disabled={(!batch && currentOnly) || (row.unavailable && (batch || !multiple || !selected))}
            title={info}
            onClick={() => activate(row)}
          >
            {batch ? (
              <>
                <Icon name="check" />
                {t('只选此款', 'Only this skin')}
              </>
            ) : multiple ? (
              selected ? (
                t('取消勾选', 'Deselect')
              ) : (
                t('勾选此款', 'Select skin')
              )
            ) : currentOnly ? (
              t('当前皮肤', 'Current skin')
            ) : (
              t('切换到此款', 'Switch skin')
            )}
          </button>
          {row.fold && (
            <button
              className="btn skin-expand"
              data-fold={row.id}
              aria-expanded={row.open}
              onClick={() => fold(row.id, !row.open)}
            >
              {row.open ? t('收起', 'Hide') : t('展开', 'Show')} {row.fold} <Icon name="chevronDown" />
            </button>
          )}
        </div>
        {batch && multiple && <Check row={row} picks={picks} toggle={toggle} large />}
        {rows.length > 1 && (
          <div className="skin-pages">
            <span>
              {index + 1} / {rows.length}
            </span>
            <SkinArrows step={step} />
          </div>
        )}
      </div>
      {preview !== 'full' && (
        <SkinStrip
          keys={keys}
          active={index}
          square={preview === 'tile'}
          onActive={select}
          renderCard={renderCard}
        />
      )}
    </>
  );
}
