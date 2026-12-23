import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../shared/Icon';
export function ManifestMenu({ name, label, children }: { name: string; label: ReactNode; children: ReactNode }) {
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
        {label}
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
          {children}
        </div>
      )}
    </div>
  );
}
