import type { RecordJob, RecordSize, Texture } from './record-paint';

export function recordRenderer(stage: HTMLDivElement, theme: RecordSize['theme'], recover?: () => void) {
  const layers = new Map(Array.from(stage.querySelectorAll('canvas'), (canvas) => [canvas.className, canvas]));
  const sky = layers.get('sky')!;
  let pending: RecordSize | undefined;
  let worker: Worker | undefined;
  let painting = false;

  function layout({ name, cssWidth, cssHeight }: Texture) {
    const canvas = layers.get(name)!;
    if (cssWidth && cssHeight) {
      canvas.style.width = cssWidth + '%';
      canvas.style.height = cssHeight + '%';
    }
    return canvas;
  }

  function render(size: RecordSize) {
    if (!recover) {
      void import('./record-paint').then(({ paintRecord }) => {
        if (pending !== size) return;
        paintRecord(size, (texture) => {
          const canvas = layout(texture);
          canvas.width = texture.width;
          canvas.height = texture.height;
          return canvas.getContext('2d', { willReadFrequently: true })!;
        });
        stage.style.visibility = '';
      });
      return;
    }
    if (painting) return;
    try {
      painting = true;
      const job: RecordJob = { size };
      if (!worker) {
        worker = new Worker(new URL('./record-worker.ts', import.meta.url), { type: 'module' });
        // 画布移交后不能在原节点再创建上下文。线程不可用时由组件换回一组本地画布。
        worker.onerror = (event) => {
          event.preventDefault();
          if (pending) recover();
        };
        job.surfaces = new Map();
        for (const [name, canvas] of layers) job.surfaces.set(name, canvas.transferControlToOffscreen());
      }
      worker.onmessage = ({ data }: MessageEvent<Texture[] | null>) => {
        painting = false;
        if (!pending) return;
        // 线程直接画到对应图层。连续缩放时只补画最后一次尺寸，恢复上下文也重新生成纹理。
        if (!data || pending !== size) return render(pending);
        for (const item of data) layout(item);
        stage.style.visibility = '';
      };
      worker.postMessage(job, job.surfaces ? [...job.surfaces.values()] : []);
    } catch {
      recover();
    }
  }

  stage.style.visibility = 'hidden';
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
      worker?.terminate();
      if (!recover) for (const canvas of layers.values()) canvas.width = 0;
    },
  };
}
