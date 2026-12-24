import { type ReactNode, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from '../shared/Icon';
import { t } from '../shared/i18n';
import './mobile-find.css';

const narrow = matchMedia('(max-width: 679px)');
function subscribe(change: () => void) {
  narrow.addEventListener('change', change);
  return () => narrow.removeEventListener('change', change);
}
export function useMobileFind() {
  return useSyncExternalStore(subscribe, () => narrow.matches);
}

type Panel = 'roster-dialog' | 'filter-dialog' | 'library-roster-dialog' | 'library-filter-dialog';

// 目录和检索头分别挂在两个 React 根节点上，面板的开关、焦点和 Esc 由原生对话框管理。
export function openPanel(id: Panel) {
  const dialog = document.getElementById(id) as HTMLDialogElement | null;
  if (!dialog || dialog.open) return;
  dialog.showModal();
  dialog.querySelector('.roster-item.active')?.scrollIntoView({ block: 'nearest' });
}

export function FindDialog({
  id,
  title,
  children,
  onClose,
}: {
  id: Panel;
  title: string;
  children: ReactNode;
  onClose?(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const roster = id === 'roster-dialog';
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const find = dialog.closest<HTMLElement>('#find')!;
    // 导航可以由教程或程序切换，隐藏的模态框不能继续占用键盘焦点。
    const observer = new MutationObserver(() => {
      const library = id.startsWith('library-');
      if (dialog.open && (find.hidden || find.classList.contains('show-favorites') !== library)) dialog.close();
      if (roster) setVisible(dialog.open);
    });
    observer.observe(find, { attributes: true, attributeFilter: ['hidden', 'class'] });
    // 关闭的目录仍可由外部按钮打开。只保留对话框外壳，搜索词和当前英雄由检索会话维护。
    if (roster) observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    return () => {
      observer.disconnect();
      dialog.close();
    };
  }, [id, roster]);
  return (
    <dialog
      id={id}
      ref={ref}
      className="find-dialog"
      aria-labelledby={id + '-title'}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="find-dialog-body">
        <header>
          <b id={id + '-title'}>{title}</b>
          <button className="toolbar-icon" aria-label={t('关闭', 'Close')} onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </header>
        {(!roster || visible) && children}
        {id.endsWith('filter-dialog') && (
          <div className="find-dialog-footer">
            <button className="btn btn-primary" onClick={() => ref.current?.close()}>
              {t('查看结果', 'Show results')}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
