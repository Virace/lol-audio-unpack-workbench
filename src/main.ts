import type { Backend } from '../contract/v1';
import { connect, has, lifetime, shutdown, webVersion } from './shared/runtime';
import { t } from './shared/i18n';
import { errorText } from './shared/http';
import { startUpdates } from './updates/state';

type Bridge = {
  directoryHandles?: boolean;
  backend: Backend<Blob | Uint8Array>;
  started: boolean;
  dispose(): void;
  ready(): void;
  fail(reason: unknown): void;
};

const frame = window.frameElement as (Element & { lauWorkbench?: Bridge }) | null;
const bridge = frame?.lauWorkbench;
const welcome = document.getElementById('welcome')!;
let disposePage: (() => void) | undefined;

function close() {
  if (lifetime.aborted) return;
  disposePage?.();
  shutdown();
}

if (bridge) {
  bridge.started = true;
  bridge.dispose = close;
}
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) close();
});

// 首屏错误不依赖业务词表。嵌入失败时不尝试连接本机，避免越过宿主的授权边界。
function unavailable(error: unknown) {
  if (lifetime.aborted) return;
  // 握手失败时不会导入 app，必须在这里解除首屏防闪，才能看到原因和重试按钮。
  delete document.documentElement.dataset.startup;
  const card = document.createElement('section');
  card.className = 'onboard-card';
  const title = document.createElement('h2');
  title.textContent = t('工作台未能启动', 'Could not start the workbench') + ' · Web ' + webVersion;
  const reason = document.createElement('p');
  reason.role = 'alert';
  reason.textContent =
    errorText(error) ||
    t('请检查服务与工作台版本后重试。', 'Check the server and workbench versions and try again.');
  const retry = document.createElement('button');
  retry.textContent = t('重试', 'Retry');
  retry.className = 'btn btn-primary';
  retry.type = 'button';
  retry.onclick = () => {
    retry.disabled = true;
    retry.textContent = t('正在启动工作台', 'Starting workbench');
    void start();
  };
  card.append(title, reason, retry);
  welcome.replaceChildren(card);
  welcome.hidden = false;
  retry.focus();
  bridge?.fail(error);
}

async function start() {
  const status = document.createElement('div');
  const delayed = window.setTimeout(() => {
    if (lifetime.aborted || !document.documentElement.hasAttribute('data-startup')) return;
    status.id = 'startup-status';
    status.setAttribute('role', 'status');
    status.textContent = t('正在启动工作台', 'Starting workbench');
    document.body.append(status);
  }, 230);
  try {
    if (window !== window.top && !bridge)
      throw new Error(t('请使用工作台接入入口。', 'Use the workbench mounting entry point.'));
    if (document.documentElement.dataset.web !== webVersion)
      throw new Error(
        t('页面与脚本版本不一致，请重新安装工作台。', 'Page and script versions differ. Reinstall the workbench.'),
      );
    const adapter = bridge ? bridge.backend : (await import('./adapters/local')).localBackend();
    await connect(adapter, bridge);
    lifetime.throwIfAborted();
    welcome.replaceChildren();
    welcome.hidden = true;
    // 模块顶部的词表索引、页面监听器和 React 根只能在握手成功后创建。
    const standalone = bridge && !has('setup') && !has('profile') && !has('tasks');
    const app = standalone ? await import('./shell/welcome') : await import('./app');
    lifetime.throwIfAborted();
    disposePage = app.dispose;
    await app.start();
    lifetime.throwIfAborted();
    bridge?.ready();
    if (has('lauUpdate')) startUpdates();
  } catch (error) {
    unavailable(error);
  } finally {
    clearTimeout(delayed);
    status.remove();
  }
}
void start();
