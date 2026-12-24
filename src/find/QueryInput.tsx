import { useState, useTransition, type ComponentProps } from 'react';

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onQuery(text: string): void;
};

// 输入框同步回显。检索会话立即更新查询条件，昂贵的目录、筛选项和列表渲染可被下一次输入打断。
export function QueryInput({ value, onQuery, ...props }: Props) {
  const [draft, setDraft] = useState(value);
  const [pending, start] = useTransition();
  return (
    <input
      {...props}
      value={pending ? draft : value}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        start(() => onQuery(next));
      }}
    />
  );
}
