import { Icon } from './Icon';

type Props = { children: string; detail?: string; title?: string; tip?: string };

// 只负责同一按钮里的文字与箭头。分类和展开能独立操作时，仍由各自的按钮处理。
export function DropdownLabel({ children, detail, title, tip }: Props) {
  return (
    <span className="dropdown-label">
      <span className="dropdown-text" title={title} data-tip={tip}>
        {children}
      </span>
      {detail && <small>{detail}</small>}
      <Icon name="chevronDown" />
    </span>
  );
}
