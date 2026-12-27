// 同一操作的边界由测试动作决定，不能依赖可能被重新创建的节点或计时器。
export function watch(
  doc,
  report,
  name,
  { zip = false, short = false, reduced = false, cycle = false, fault } = {},
) {
  const scope = zip ? '#dialog' : '#result-progress';
  const selector = scope + ' .orbit-progress';
  const started = performance.now();
  // 切英雄前就挂监听，此时上一次等待可能还没卸载。
  const outgoing = doc.querySelector(selector);
  const pending = () =>
    doc.querySelector(zip ? '#dialog[open] .direct-export[aria-busy=true]' : '#results[aria-busy=true]');
  const frames = (report.frames[name] = []);
  const row = {
    name,
    armedAt: Math.round(started),
    entries: 0,
    appearances: 0,
    restarts: 0,
    backwards: 0,
    angleErrors: 0,
    maxAngleError: 0,
    blank: 0,
    maxShift: 0,
    clockShift: 0,
    titleShift: 0,
    maxFrame: 0,
    longFrames: 0,
    phases: [],
    rates: [],
    longestTurns: [],
    titles: [],
  };
  report.tests.push(row);
  const fail = (message) => {
    const text = name + ' ' + message;
    if (!report.errors.includes(text)) report.errors.push(text);
  };
  const nodes = new Set();
  let previous, first, handle, art, restore;
  const tracks = new Map();
  const times = new Set();
  row.events = [];
  row.rewinds = [0, 0, 0];
  row.layersReplaced = 0;
  row.svgReplaced = 0;
  row.rawShift = 0;
  row.rawClockShift = 0;
  const enter = (e) => {
    const node = e.target.closest(selector);
    if (!node || node === outgoing) return;
    if (e.animationName === 'progress-in') row.entries++;
    if (['progress-in', 'record-turn', 'star-turn'].includes(e.animationName))
      row.events.push([Math.round(performance.now() - started), e.animationName]);
  };
  doc.addEventListener('animationstart', enter, true);
  const scan = (mutations) => {
    // 同一轮内挂载又移除的等待也要计入，不能只看轮询时留下的节点。
    for (const mutation of mutations) {
      for (const child of mutation.addedNodes) {
        if (child.nodeType !== 1) continue;
        const node = child.matches('.orbit-progress') ? child : child.querySelector('.orbit-progress');
        if (node && node !== outgoing) nodes.add(node);
      }
    }
  };
  const observer = new MutationObserver(scan);
  observer.observe(doc.querySelector(scope), { childList: true, subtree: true });
  const center = (node) => {
    const r = node.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const delta = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const visible = (node) =>
    node?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    node.getBoundingClientRect().width > 0 &&
    node.getBoundingClientRect().height > 0;
  const snap = (node, now) => {
    const svg = node.querySelector('.progress-art svg');
    if (!first && !visible(svg)) return;
    if (doc.hidden) fail('页面在后台');
    const record = svg?.querySelector('.spinning-record');
    const timer = node.querySelector('.progress-time');
    const read = (sel) => node.querySelector(sel)?.textContent.trim() ?? '';
    const frame = {
      t: Math.round(now - started),
      time: read('.progress-time'),
      rate: read('.read-rate'),
      phase: node.querySelector('.read-label')?.dataset.phase,
      title: read('.progress-title'),
      feedback: read('.read-feedback'),
      quantity: read('.progress-quantity'),
      clocks: [],
    };
    if (!pending()) frame.exiting = true;
    if (previous) {
      const gap = now - previous;
      row.maxFrame = Math.max(row.maxFrame, Math.round(gap));
      if (gap > 50) row.longFrames++;
    }
    previous = now;
    frames.push(frame);
    if (!visible(svg) || !visible(timer) || (!reduced && !visible(record))) {
      row.blank++;
      frame.blank = true;
      return;
    }
    frame.center = center(svg);
    frame.timer = center(timer);
    // 保留视口绝对位移，单独剔除宿主对话框既定的入场平移和缩放。
    const parent = node.closest('dialog');
    const matrix = parent && new DOMMatrix(doc.defaultView.getComputedStyle(parent).transform);
    const local = ([x, y]) => {
      if (!parent) return [x, y];
      const [cx, cy] = center(parent);
      return [cx - matrix.e + (x - cx) / matrix.a, cy - matrix.f + (y - cy) / matrix.d];
    };
    frame.local = local(frame.center);
    frame.localTime = local(frame.timer);
    frame.localTitle = local(center(node.querySelector('.progress-title')));
    if (record) {
      const transform = record.getScreenCTM();
      frame.angle = +((Math.atan2(transform.b, transform.a) * 180) / Math.PI).toFixed(2);
    }
    if (!first) {
      first = frame;
      art = svg;
      row.firstMs = frame.t;
    }
    row.rawShift = Math.max(row.rawShift, delta(frame.center, first.center));
    row.rawClockShift = Math.max(row.rawClockShift, delta(frame.timer, first.timer));
    row.maxShift = Math.max(row.maxShift, delta(frame.local, first.local));
    row.clockShift = Math.max(row.clockShift, delta(frame.localTime, first.localTime));
    row.titleShift = Math.max(row.titleShift, delta(frame.localTitle, first.localTitle));
    if (art !== svg) {
      row.svgReplaced++;
      art = svg;
    }
    const time = frame.time.match(/^(\d+):(\d\d)$/);
    if (!time) fail('缺少计时');
    else {
      const seconds = Number(time[1]) * 60 + Number(time[2]);
      if (seconds < Math.max(...times)) row.backwards++;
      times.add(seconds);
    }
    if (frame.phase && !row.phases.includes(frame.phase)) row.phases.push(frame.phase);
    if (frame.rate && !row.rates.includes(frame.rate)) row.rates.push(frame.rate);
    if (frame.title !== row.titles.at(-1)) row.titles.push(frame.title);
    const layers = svg.querySelectorAll('.spinning-record,.orbit-star');
    if (reduced) {
      if (layers.length) fail('减少动效仍在旋转');
      return;
    }
    if (layers.length !== 3) fail('盘面或星环缺失');
    for (const [i, layer] of layers.entries()) {
      const motion = layer
        .getAnimations()
        .find((a) => a.animationName === (layer === record ? 'record-turn' : 'star-turn'));
      if (!motion) {
        fail('缺少旋转动画');
        continue;
      }
      const { currentIteration, progress } = motion.effect.getComputedTiming();
      const ticks = motion.currentTime;
      const turns = currentIteration + progress;
      const start = motion.startTime;
      frame.clocks.push({ start, ticks, turns });
      if (layer === record) {
        // 同一帧的实际方向与累计相位取最短圆周差，跨圈和漏帧无需猜测帧率。
        const diff = (frame.angle - turns * 360) % 360;
        const error = Math.abs(((diff + 540) % 360) - 180);
        row.maxAngleError = Math.max(row.maxAngleError, error);
        if (!Number.isFinite(error) || error > 0.05) {
          frame.angleError = error;
          row.angleErrors++;
        }
      }
      const prev = tracks.get(i);
      let origin = prev?.origin ?? turns;
      if (prev) {
        if (prev.layer !== layer) row.layersReplaced++;
        if (prev.motion !== motion || (prev.start !== null && start !== prev.start)) {
          row.restarts++;
          origin = turns;
        }
        // 累计圈数保留整数部分，自然跨圈时进度归零不代表回播。
        if (ticks < prev.ticks || turns + 1e-6 < prev.turns) {
          row.backwards++;
          row.rewinds[i]++;
          origin = turns;
        }
      }
      // 分段保留最长连续运动。重播前已跨过的自然循环仍需计入观察覆盖。
      row.longestTurns[i] = Math.max(row.longestTurns[i] ?? 0, turns - origin);
      tracks.set(i, { layer, start, ticks, turns, motion, origin });
    }
    // 在真实动画上制造一次故障，不修改采样值。
    if (fault && !row.injected && frame.t - first.t > 650) {
      row.injected = fault;
      if (fault === 'replay') svg.replaceWith(svg.cloneNode(true));
      if (fault === 'clock') tracks.get(0).motion.currentTime = 0;
      if (fault === 'visual') {
        record.style.setProperty('transform', 'rotate(0deg)', 'important');
        restore = () => record.style.removeProperty('transform');
      }
      if (fault === 'move' || fault === 'hide') {
        const key = fault === 'move' ? 'translate' : 'visibility';
        svg.style[key] = fault === 'move' ? '0 11px' : 'hidden';
        restore = () => svg.style.removeProperty(key);
      }
    }
  };
  function sample() {
    const node = doc.querySelector(selector);
    // 解锁和卸载可能跨帧。解锁后仍显示就继续量，整层退出后不把空白算进等待。
    if (node && node !== outgoing && (pending() || visible(node))) {
      nodes.add(node);
      const reset = restore;
      restore = undefined;
      snap(node, performance.now());
      reset?.();
    } else if (first && pending()) {
      row.blank++;
      frames.push({ t: Math.round(performance.now() - started), blank: true, clocks: [] });
    }
    handle = requestAnimationFrame(sample);
  }
  sample();
  return () => {
    cancelAnimationFrame(handle);
    scan(observer.takeRecords());
    observer.disconnect();
    doc.removeEventListener('animationstart', enter, true);
    row.appearances = nodes.size;
    row.frames = frames.length;
    row.elapsedMs = Math.round(performance.now() - started);
    if (short) {
      if (nodes.size || row.entries) fail('短请求闪现');
      return row;
    }
    if (!first || frames.length < 2) fail('没有可见等待');
    if (nodes.size !== 1 || (!reduced && row.entries !== 1)) fail('入场次数异常');
    const starts = (name) => row.events.filter((e) => e[1] === name).length;
    if (
      row.restarts ||
      row.svgReplaced ||
      row.layersReplaced ||
      starts('record-turn') !== (reduced ? 0 : 1) ||
      starts('star-turn') !== (reduced ? 0 : 2)
    )
      fail('动画重启');
    if (row.backwards) fail('累计时间倒退');
    if (row.angleErrors) fail('盘面角度与累计相位不符');
    if (row.blank) fail('等待期间闪空');
    if (row.maxShift > 0.5 || row.clockShift > 0.5) fail('中心移动');
    if (cycle && (row.longestTurns.length !== 3 || row.longestTurns.some((n) => n < 1) || times.size < 5))
      fail('没有跨过自然循环');
    return row;
  };
}
