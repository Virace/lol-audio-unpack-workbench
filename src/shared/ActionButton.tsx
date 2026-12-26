import type { ComponentPropsWithoutRef } from 'react';
import { Icon, type IconName } from './Icon';

type Props = Omit<ComponentPropsWithoutRef<'button'>, 'children'> & {
  children: string;
  busy?: boolean;
  icon?: IconName;
};

// 保留原生提交和点击手势。切换状态只替换内容，按钮本身保留焦点与位置。
export function ActionButton({ children, busy, icon, disabled, type = 'button', ...props }: Props) {
  return (
    <button {...props} type={type} disabled={disabled || busy} aria-busy={busy || undefined}>
      <span className="action-label" key={children}>
        {children}
        {busy ? <Icon name="spinner" /> : icon && <Icon name={icon} />}
      </span>
    </button>
  );
}
