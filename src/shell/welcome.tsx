import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { lifetime } from '../shared/runtime';
import { closeDialog } from '../shared/dialog';
import type { Source } from '../shared/game-source';
import { applyPreferences, restoreBrowser } from './startup';
import { SourceAccess, listenForDrops } from './source-access';
import { preloadWorkspace } from '../source/open-source';

const welcome = document.getElementById('welcome')!;
const root = createRoot(welcome);
const entry = new AbortController();
let workspace: typeof import('../app') | undefined;

async function attach(source: Source) {
  lifetime.throwIfAborted();
  welcome.inert = true;
  try {
    const app = await preloadWorkspace();
    lifetime.throwIfAborted();
    workspace = app;
    entry.abort();
    // 首屏和名单处于不同的 React 根。一次提交后再卸载来源页，避免初始化中露出空的三栏。
    flushSync(() => app.start(source));
    root.unmount();
  } finally {
    welcome.inert = false;
  }
}

// 没有本机启动流程或后台任务的宿主，先让用户选来源。首次检测时并行取回检索、播放与交付模块。
export function start() {
  restoreBrowser();
  applyPreferences();
  listenForDrops(() => null, attach, entry.signal);
  welcome.addEventListener('submit', () => void preloadWorkspace().catch(() => {}), {
    capture: true,
    once: true,
    signal: entry.signal,
  });
  welcome.hidden = false;
  flushSync(() => root.render(<SourceAccess source={null} attach={attach} />));
  delete document.documentElement.dataset.startup;
}

export function dispose() {
  entry.abort();
  if (workspace) workspace.dispose();
  else {
    root.unmount();
    closeDialog();
  }
}
