import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { dialogSignal } from '../shared/dialog';
import { t } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { displayVersion, manifestKey, manifestLabel } from '../shared/manifests';
import { capabilities, lifetime } from '../shared/runtime';
import { ManifestIds } from './manifest-session';
import { hasPreviewTable, loadVersions, mergeVersions, type VersionRow } from './version-table';

export type ManifestMenuProps = {
  rows: VersionRow[];
  selected?: VersionRow;
  select: (row?: VersionRow) => void;
  managed?: boolean;
};

function channel(row: VersionRow) {
  if (row.channel === 'pbe') return 'PBE';
  return row.channel === 'live' ? t('正式服', 'Live') : t('后端', 'Backend');
}

function Entry({ row, channels }: { row: VersionRow; channels: boolean }) {
  return (
    <>
      <b>
        {displayVersion(row)}
        {channels && <small>{channel(row)}</small>}
      </b>
      <ManifestIds entry={row} />
    </>
  );
}

// 每次展开都从后端候选开始，只有本地预览追加开发用版本。
function Options({ rows, selected, select, managed, preview }: ManifestMenuProps & { preview: boolean }) {
  const [loaded, setLoaded] = useState<VersionRow[] | 'failed'>();
  const current = selected && manifestKey(selected);
  const update = useEffectEvent((list: VersionRow[]) => {
    const options = mergeVersions(rows, list);
    if (selected?.channel) {
      const match = options.find((row) => manifestKey(row) === current);
      if (!match || displayVersion(match) !== displayVersion(selected)) select();
      else if (match.channel !== selected.channel) select(match);
    }
    setLoaded(options);
  });
  useLayoutEffect(() => {
    if (!preview) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([lifetime, controller.signal, ...(managed ? [dialogSignal()] : [])]);
    void loadVersions(signal).then(
      (list) => {
        if (!signal.aborted) update(list);
      },
      () => {
        if (!signal.aborted) setLoaded('failed');
      },
    );
    return () => controller.abort();
  }, [preview, managed]);

  const options = Array.isArray(loaded) ? loaded : rows;
  return (
    <>
      {options.map((row) => {
        const key = manifestKey(row);
        return (
          <button
            type="button"
            key={key}
            className={current === key ? 'selected' : ''}
            aria-pressed={current === key}
            onClick={() => select(row)}
          >
            <Entry row={row} channels={preview} />
            {current === key && <Icon name="check" size={14} />}
          </button>
        );
      })}
      {preview && !Array.isArray(loaded) && (
        <small className="versions-note" role="status">
          {!loaded
            ? t('正在更新版本列表…', 'Updating versions…')
            : t('本地版本表加载失败，重新展开可重试。', 'Could not load the local version list. Reopen to retry.')}
        </small>
      )}
    </>
  );
}

export function ManifestMenu(props: ManifestMenuProps) {
  const { selected } = props;
  const [open, set] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const preview = !!capabilities.riotCdn?.pairs?.length && hasPreviewTable();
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
  const name = selected
    ? [label, preview && channel(selected), displayVersion(selected), manifestLabel(selected)]
        .filter(Boolean)
        .join(' · ')
    : label;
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
        {selected ? <Entry row={selected} channels={preview} /> : <span>{label}</span>}
        <Icon name="chevronDown" />
      </button>
      {open && (
        <div
          className="options"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) {
              set(false);
              toggle.current?.focus();
            }
          }}
        >
          <Options {...props} preview={preview} />
        </div>
      )}
      {!selected && (
        <small className="versions-note" role="status">
          {t('所选清单已变更，请重新选择版本。', 'The selected manifests changed. Choose a version again.')}
        </small>
      )}
    </div>
  );
}
