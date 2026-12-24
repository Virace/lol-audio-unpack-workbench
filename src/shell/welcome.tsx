import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { lifetime } from '../shared/runtime';
import { closeDialog, problem } from '../shared/dialog';
import type { Source } from '../shared/game-source';
import { applyPreferences, restoreBrowser } from './startup';
import { SourceAccess, listenForDrops } from './source-access';

const welcome = document.getElementById('welcome')!;
const root = createRoot(welcome);
const entry = new AbortController();
let workspace: typeof import('../app') | undefined;

async function attach(source: Source) {
  if (lifetime.aborted || welcome.inert) return;
  welcome.inert = true;
  try {
    const app = await import('../app');
    if (lifetime.aborted) return;
    workspace = app;
    entry.abort();
    root.unmount();
    await app.start(source);
  } catch (error) {
    if (!lifetime.aborted) problem(error);
  } finally {
    welcome.inert = false;
  }
}

// 没有本机启动流程或后台任务的宿主，先让用户选来源。首次检测时并行取回检索、播放与交付模块。
export function start() {
  restoreBrowser();
  applyPreferences();
  listenForDrops(() => null, attach, entry.signal);
  welcome.addEventListener('submit', () => void import('../app').catch(() => {}), {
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
