import { useEffect, useRef, useState } from 'react';
import { t } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { displayVersion, manifestKey, manifestLabel, type ManifestRow } from '../shared/manifests';
import { ManifestIds } from './manifest-session';

export type ManifestMenuProps = {
  rows: ManifestRow[];
  selected?: ManifestRow;
  select: (row?: ManifestRow) => void;
};

function title(row: ManifestRow) {
  return (row.channel === 'pbe' ? 'PBE ' : '') + displayVersion(row);
}

function Entry({ row }: { row: ManifestRow }) {
  return (
    <>
      <b>{title(row)}</b>
      <ManifestIds entry={row} />
    </>
  );
}

export function ManifestMenu({ rows, selected, select }: ManifestMenuProps) {
  const [open, set] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) set(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [open]);
  const label = t('选择游戏版本', 'Select game version');
  const name = selected ? [label, title(selected), manifestLabel(selected)].join(' · ') : label;
  return (
    <div
      className="menu manifest-select"
      ref={wrap}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          e.preventDefault();
          set(false);
          toggle.current?.focus();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault();
          if (!open) set(true);
          const direction = e.key;
          requestAnimationFrame(() => {
            const items = Array.from(
              wrap.current?.querySelectorAll<HTMLButtonElement>('.options button:not(:disabled)') ?? [],
            );
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (!items.length) return;
            items[
              direction === 'Home'
                ? 0
                : direction === 'End' || (index < 0 && direction === 'ArrowUp')
                  ? items.length - 1
                  : (index + (direction === 'ArrowDown' ? 1 : -1) + items.length) % items.length
            ]?.focus();
          });
        }
      }}
    >
      <button ref={toggle} type="button" aria-expanded={open} aria-label={name} onClick={() => set(!open)}>
        <Icon name="file" />
        {selected ? <Entry row={selected} /> : <span>{label}</span>}
        <Icon name="chevronDown" />
      </button>
      {open && (
        <div className="options">
          {rows.map((row) => (
            <button
              type="button"
              key={manifestKey(row)}
              className={row === selected ? 'selected' : ''}
              aria-pressed={row === selected}
              onClick={() => {
                select(row);
                set(false);
                toggle.current?.focus();
              }}
            >
              <Entry row={row} />
              {row === selected && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
