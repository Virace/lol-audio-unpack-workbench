import type { RecordLayer, RecordSize, Texture } from './record-paint';

// 从页面最终使用的画布抽样。盘面应有不透明的中心和透明角，环、频谱和高光都穿过中轴。
function visiblePixels(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const { width, height, className } = canvas;
  const x = width >> 1;
  if (className === 'sky' || className === 'record') {
    const [r, g, b, a] = ctx.getImageData(x, height >> 1, 1, 1).data;
    if (!a || (r === 255 && g === 255 && b === 255)) return false;
    return className === 'sky' || (a === 255 && !ctx.getImageData(0, 0, 1, 1).data[3]);
  }
  const column = ctx.getImageData(x, 0, 1, height).data;
  if (column[(height >> 1) * 4 + 3]) return false;
  for (let i = 3; i < column.length; i += 4) if (column[i]) return true;
  return false;
}

export function recordRenderer(stage: HTMLDivElement, theme: RecordSize['theme'], ready: (ok: boolean) => void) {
  const layers = new Map(Array.from(stage.querySelectorAll('canvas'), (canvas) => [canvas.className, canvas]));
  const sky = layers.get('sky')!;
  let pending: RecordSize | undefined;
  let worker: Worker | undefined;
  let timeout: number | undefined;
  let local = typeof Worker === 'undefined' || !globalThis.OffscreenCanvas?.prototype.transferToImageBitmap;

  function surface({ name, width, height, cssWidth, cssHeight }: Texture) {
    const canvas = layers.get(name)!;
    canvas.width = width;
    canvas.height = height;
    if (cssWidth && cssHeight) {
      canvas.style.width = cssWidth + '%';
      canvas.style.height = cssHeight + '%';
    }
    return canvas.getContext('2d', { willReadFrequently: true })!;
  }

  const complete = () => [...layers.values()].every(visiblePixels);

  async function paintLocal(size: RecordSize) {
    // 主线程绘图分块也可能因网络中断迟迟不到。等待期间不把静态图当作首帧。
    const fallback = window.setTimeout(() => {
      if (pending === size) ready(false);
    }, 3000);
    try {
      const { paintRecord } = await import('./record-paint');
      if (pending !== size) return;
      paintRecord(size, surface);
      ready(complete());
    } catch {
      // 绘图模块、上下文或渐变不可用时，继续显示同主题静态图。
      if (pending === size) ready(false);
    } finally {
      clearTimeout(fallback);
    }
  }

  function recover() {
    if (!pending || local) return;
    clearTimeout(timeout);
    worker?.terminate();
    worker = undefined;
    local = true;
    void paintLocal(pending);
  }

  function render(size: RecordSize) {
    if (local) {
      void paintLocal(size);
      return;
    }
    if (timeout !== undefined) return;
    try {
      if (!worker) {
        worker = new Worker(new URL('./record-worker.ts', import.meta.url), { type: 'module' });
        worker.onerror = (event) => {
          event.preventDefault();
          recover();
        };
        worker.onmessageerror = recover;
      }
      worker.onmessage = ({ data }: MessageEvent<RecordLayer[]>) => {
        clearTimeout(timeout);
        timeout = undefined;
        if (!Array.isArray(data)) return recover();
        try {
          if (!pending || local) return;
          if (pending !== size) return render(pending);
          if (data.length !== layers.size) return recover();
          for (const layer of data) surface(layer).drawImage(layer.bitmap, 0, 0);
          if (complete()) ready(true);
          else recover();
        } catch {
          recover();
        } finally {
          // 连续缩放时只补画最后一次尺寸，过期的整帧也要释放。
          for (const layer of data) layer.bitmap?.close();
        }
      };
      timeout = window.setTimeout(recover, 3000);
      worker.postMessage(size);
    } catch {
      recover();
    }
  }

  return {
    paint() {
      const w = sky.clientWidth,
        h = sky.clientHeight;
      if (!w || !h) return;
      const compact = !!stage.closest('.handheld');
      const r = compact ? Math.min(w * 0.175, h * 0.3, 73) : Math.min(w * 0.127, h * 0.228, 184);
      stage.style.setProperty('--cx', w / 2 + 'px');
      stage.style.setProperty('--cy', h / 2 + 'px');
      stage.style.setProperty('--radius', r + 'px');
      pending = { theme, w, h, compact, r, dpr: devicePixelRatio };
      render(pending);
    },
    close() {
      pending = undefined;
      clearTimeout(timeout);
      worker?.terminate();
      for (const canvas of layers.values()) canvas.width = 0;
    },
  };
}
