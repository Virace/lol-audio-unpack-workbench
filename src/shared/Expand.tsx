import type { ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';

type PanelProps = { children: ReactNode; onOpened?: () => void };

function Panel({ children, onOpened }: PanelProps) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  return (
    <motion.div
      inert={!present}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      onAnimationComplete={present ? onOpened : undefined}
      transition={{ duration: reduced ? 0 : 0.24, ease: [0.2, 0.75, 0.25, 1] }}
      style={{ overflow: 'clip', overflowClipMargin: '6px' }}
    >
      {children}
    </motion.div>
  );
}

// 内容按实际高度展开。收起时立即退出键盘顺序，避免继续操作已过期的选项。
export function Expand({ open, panelKey, ...props }: PanelProps & { open: boolean; panelKey?: string }) {
  return <AnimatePresence initial={false}>{open && <Panel key={panelKey} {...props} />}</AnimatePresence>;
}
