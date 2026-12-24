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
  commit: (ids: Set<number>) => void;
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
  commit,
  fold,
}: Props) {
  const load = useMemo(() => skinPictures(scope, signal), [scope, signal]);
  const [current, setCurrent] = useState(() =>
    identity(rows.find((row) => row.items.some((s) => initial.has(s.id))) ?? rows[0]),
  );
  // 筛选或展开会改变下标。翻页只更新预览，勾选仍以完整皮肤 ID 为准。
  const index = Math.max(
    0,
    rows.findIndex((row) => identity(row) === current),
  );
  const row = rows[index];
  const skin = row.items[0];
  const { info, note } = describeRow(row);
  const slide = useRef<HTMLDivElement>(null);
  const gesture = useRef<number | null>(null);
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

  function renderCard(at: number) {
    const card = rows[at];
    const variant = card.items[0];
    const details = describeRow(card);
    return (
      <div className="skin-card" key={identity(card)}>
        <SkinPicture load={load} variant={variant} art={preview === 'tile' ? 'tile' : 'loading'} />
        <button
          className="skin-thumb"
          aria-pressed={at === index}
          data-skin={at}
          title={[caption(card), details.note, details.info].filter(Boolean).join(' · ')}
          onClick={() => select(at)}
        >
          <span className="skin-number">#{variant.skin}</span>
          <span className="skin-caption">
            <strong>{caption(card)}</strong>
            <span className="skin-tags">{badges(card)}</span>
          </span>
        </button>
        {multiple && <Check row={card} picks={picks} toggle={toggle} />}
      </div>
    );
  }

  return (
    <>
      <div
        className={'skin-slide' + (preview === 'full' ? ' skin-full' : '')}
        ref={slide}
        role="group"
        aria-label={t('皮肤原画', 'Skin artwork')}
        onTouchStart={(event) => {
          gesture.current =
            event.touches.length === 1 && !(event.target as Element).closest('button, label')
              ? event.touches[0].clientX
              : null;
        }}
        onTouchEnd={(event) => {
          if (gesture.current == null) return;
          const dx = event.changedTouches[0].clientX - gesture.current;
          if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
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
            className="btn skin-use"
            title={info}
            onClick={() => commit(new Set(row.items.map((s) => s.id)))}
          >
            <Icon name={batch ? 'check' : 'volume'} />
            {batch ? t('只选此款', 'Only this skin') : t('查看声音', 'Browse audio')}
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
        {multiple && <Check row={row} picks={picks} toggle={toggle} large />}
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
          count={rows.length}
          active={index}
          square={preview === 'tile'}
          onActive={select}
          renderCard={renderCard}
        />
      )}
    </>
  );
}
