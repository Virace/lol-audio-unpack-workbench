// 独立窗口为每次挂载提供自己的模块、挂载点和监听器。宿主和入口必须同源。
/** @type {WeakMap<HTMLElement, import('../contract/v1').Workbench>} */
const instances = new WeakMap();

/**
 * @param {HTMLElement} container
 * @param {import('../contract/v1').Backend<Blob> | import('../contract/v1').Backend} backend
 * @param {{directoryHandles?: boolean}} [options] 宿主确认可用 drop 打开只读目录句柄并允许本站记住目录。
 * @returns {import('../contract/v1').Workbench}
 */
export function mountWorkbench(container, backend, options) {
  const page = new URL('./index.html', import.meta.url);
  if (page.origin !== container.ownerDocument.location.origin || page.origin === 'null')
    throw new Error('Serve the workbench and its host from the same origin.');
  instances.get(container)?.close();
  const frame = container.ownerDocument.createElement('iframe');
  frame.title = 'LoL Audio Unpack';
  frame.style.cssText = 'width:100%;height:100%;border:0;display:block';
  let closed = false;
  /** @type {(reason:unknown)=>void} */
  let fail = () => {};
  /** @type {()=>void} */
  let done = () => {};
  /** @type {Promise<void>} */
  const ready = new Promise((resolve, reject) => {
    done = resolve;
    fail = reject;
  });
  const bridge = {
    backend,
    directoryHandles: options?.directoryHandles === true,
    started: false,
    ready: done,
    fail,
    dispose: () => {},
  };
  const instance = {
    ready,
    close() {
      if (closed) return;
      closed = true;
      instances.delete(container);
      try {
        bridge.dispose();
      } finally {
        frame.remove();
        fail(new DOMException('Workbench closed', 'AbortError'));
        backend.close();
      }
    },
  };
  ready.catch(() => {});
  Object.defineProperty(frame, 'lauWorkbench', { value: bridge });
  frame.addEventListener(
    'load',
    () => {
      if (!bridge.started && !closed) fail(new Error('Check the workbench URL and its script permissions.'));
    },
    { once: true },
  );
  frame.addEventListener('error', () => fail(new Error('Cannot load the workbench.')), { once: true });
  frame.src = page.href;
  instances.set(container, instance);
  container.append(frame);
  return instance;
}
