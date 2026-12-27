// 宿主只从同一个版本目录装配。挂载失败时不回退到本机服务。
const container = document.getElementById('workbench');
const zh = navigator.language.toLowerCase().startsWith('zh');
document.documentElement.lang = zh ? 'zh-CN' : 'en';
let instance;
const status = document.createElement('div');
const delayed = setTimeout(() => {
  status.setAttribute('role', 'status');
  status.textContent = zh ? '正在启动工作台' : 'Starting workbench';
  container.prepend(status);
}, 230);
try {
  const [{ mountWorkbench }, { createBackend }, response] = await Promise.all([
    import('./workbench/dist/workbench.js'),
    import('./backend/dist/backend.js'),
    fetch(new URL('./lau-resources-v1.json', import.meta.url)),
  ]);
  if (!response.ok) throw new Error('Resource bundle HTTP ' + response.status);
  const backend = createBackend(await response.json());
  instance = mountWorkbench(container, backend, { directoryHandles: true });
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) instance.close();
  });
  await instance.ready;
  container.dataset.ready = 'true';
} catch (error) {
  console.error('LAU startup failed', container.dataset.build, error);
  instance?.close();
  container.setAttribute('role', 'alert');
  container.textContent = zh
    ? '工作台加载失败。请刷新页面重试，或使用 LAU 离线版。'
    : 'The workbench could not load. Reload this page or use LAU offline.';
} finally {
  clearTimeout(delayed);
  status.remove();
}
