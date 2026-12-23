import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { t, useLanguage } from '../shared/i18n';

type Appearance = { theme: 'hextech' | 'dark' | 'light'; source: 'game' | 'cdn'; done: boolean };
const tau = 2 * Math.PI;
const { sin, cos, pow, abs } = Math;
const alpha = (hex: string, k: number) =>
  hex +
  Math.round(255 * Math.max(0, Math.min(k, 1)))
    .toString(16)
    .padStart(2, '0');

function draw(stage: HTMLDivElement, theme: Appearance['theme']) {
  const canvas = stage.querySelector<HTMLCanvasElement>('.sky')!;
  let ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(2, Math.max(1.3, window.devicePixelRatio), 2880 / w, 2160 / h);
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const light = theme === 'light',
    hex = theme === 'hextech';
  const x0 = w / 2,
    y0 = h / 2;
  const compact = !!stage.closest('.handheld');
  const r = compact ? Math.min(w * 0.175, h * 0.3, 73) : Math.min(w * 0.127, h * 0.228, 184);
  stage.style.setProperty('--cx', x0 + 'px');
  stage.style.setProperty('--cy', y0 + 'px');
  stage.style.setProperty('--radius', r + 'px');
  const metal = hex ? '#f8cd81' : light ? '#2673cd' : '#91cdff';
  const cold = hex ? '#50ecff' : light ? '#2883df' : '#54c6ff';
  const ice = hex ? '#a4ffff' : '#c1f2ff';
  const cyan = hex ? '#11bddd' : '#0b87ff';
  const gold = hex
    ? ['#6b4117', '#c48940', '#ffe39a', '#9b6521', '#ffefbc', '#ffd370', '#9b6530', '#ffe7ab', '#8b5a23']
    : ['#134482', '#4b9ddf', '#dcf9ff', '#3882ce', '#f2f8ff', '#88ceff', '#2280d3', '#d9f4ff', '#275291'];
  let seed = 4117;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  ctx.scale(scale, scale);
  ctx.translate(x0, y0);
  ctx.scale(r / 200, r / 200);
  const left = (-x0 * 200) / r,
    right = ((w - x0) * 200) / r;
  type Color = string | CanvasGradient;
  function gradient(g: CanvasGradient, colors: string[]) {
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  // 所有可动部分保留独立纹理。切换来源只改变合成层角度，不进入绘图流程。
  function layer(name: string, width: number, height = width) {
    const el = stage.querySelector<HTMLCanvasElement>('.' + name)!;
    const k = (r / 200) * Math.min(2.25, Math.max(1.7, devicePixelRatio));
    el.width = Math.ceil(k * width);
    el.height = Math.ceil(k * height);
    ctx = el.getContext('2d', { willReadFrequently: true })!;
    ctx.translate(el.width / 2, el.height / 2);
    ctx.scale(el.width / width, el.height / height);
    el.style.width = width / 4 + '%';
    el.style.height = height / 4 + '%';
  }
  function halo(x: number, y: number, rx: number, ry: number, c: string, p: number, tilt = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, alpha(c, p));
    g.addColorStop(0.19, alpha(c, p * 0.72));
    g.addColorStop(0.6, alpha(c, p * 0.16));
    g.addColorStop(1, alpha(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  function circle(rad: number, stroke?: Color, line = 1, fill?: Color, x = 0, y = 0) {
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, tau);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = line;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  function path(coords: number[], color: Color, width = 1, fill = false) {
    ctx.beginPath();
    ctx.moveTo(coords[0], coords[1]);
    for (let i = 2; i < coords.length; i += 2) ctx.lineTo(coords[i], coords[i + 1]);
    if (fill) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function star(x: number, y: number, size: number, c: string) {
    halo(x, y, size * 3, size * 3, c, 0.45);
    halo(x, y, size * 4, size * 0.21, c, 0.42);
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    for (let i = 0; i < 4; i++)
      ctx.quadraticCurveTo(
        x,
        y,
        x + size * cos((i * tau) / 4) * (i % 2 ? 1 : 0.63),
        y + size * sin((i * tau) / 4),
      );
    ctx.fillStyle = light ? c : '#fffce2';
    ctx.fill();
  }
  function diamond(x: number, y: number, s: number, ink: Color) {
    path([x - s * 0.68, y, x, y - s, x + s * 0.68, y, x, y + s], ink, 1, true);
  }

  // 星光和远处的波纹在唱片背后。小屏只占标题上方的空间。
  const faint = light ? 0.64 : 1;
  halo(25, -42, 570, 530, hex ? '#0b567a' : '#174d9a', faint * 0.56, -0.6);
  halo(-56, 0, 375, 320, cyan, 0.22 * faint);
  halo(135, -129, 490, 180, cold, 0.22 * faint, -0.72);
  halo(177, 183, 307, 227, hex ? '#133785' : '#1769bb', 0.32 * faint);
  halo(-134, -155, 200, 220, cyan, 0.12 * faint);
  for (let i = 0; i < 185; i++) {
    const t = rand() * tau,
      d = 215 + rand() * 230;
    halo(
      cos(t) * d,
      sin(t) * d,
      16 + rand() * 115,
      4 + rand() * 70,
      i % 2 ? cold : cyan,
      rand() * 0.043 * faint,
      t * 0.86,
    );
  }
  for (let i = 0; i < 1500; i++) {
    const x = rand() * 1110 - 555,
      y = rand() * 1080 - 540;
    const v = Math.max(0, 1 - (x * x + y * y) / 310000);
    if (!v) continue;
    const size = rand() ** 4 * 1.1 + 0.22;
    const shade = i % 4 === 0 ? metal : i % 3 ? ice : cold;
    circle(size, undefined, 0, alpha(light ? cyan : shade, rand() * 0.79 * v), x, y);
    if (size > 1.02) halo(x, y, size * 5, size * 5, shade, rand() * 0.36 * v);
  }

  // 多条分色细线共用一组相位，在两处交汇。
  ctx.save();
  ctx.globalCompositeOperation = light ? 'source-over' : 'screen';
  const wave = -1100;
  for (let band = 0; band < 3; band++) {
    const hue = band === 1 ? metal : band === 0 ? cold : cyan;
    const paint = ctx.createLinearGradient(wave, 0, 1100, 0);
    const p = (band === 1 ? 0.24 : 0.31) * faint;
    paint.addColorStop(0, alpha(hue, 0));
    paint.addColorStop(0.1, alpha(hue, 0.5 * p));
    paint.addColorStop(0.25, alpha(hue, 0.86 * p));
    paint.addColorStop(0.54, alpha(hue, 0.14 * p));
    paint.addColorStop(0.74, alpha(hue, 0.95 * p));
    paint.addColorStop(1, alpha(hue, 0));
    const count = band === 1 ? 12 : 64;
    for (let i = 0; i < count; i++) {
      const v = i / count,
        z = v - 0.5;
      ctx.beginPath();
      for (let x = Math.max(wave, left - 4); x <= Math.min(1100, right + 4); x += 3) {
        const t = x / 100;
        const y =
          8 -
          5 * t +
          (band === 1 ? 10 : band === 2 ? 27 : 0) +
          (31 + 15 * band) * sin(t * 1.86 + z * 2.3 + band * 0.86) +
          28 * sin(t * 3.45 - z * 1.65 + band * 0.33) +
          47 * z * cos(t * 4.1 + band) +
          7 * z * sin(t * 8);
        ctx.lineTo(x, y);
      }
      ctx.lineWidth = i === 0 ? 1.18 : 0.65;
      ctx.strokeStyle = paint;
      ctx.globalAlpha = i === 0 ? 0.95 : rand() * 0.6 + 0.14;
      ctx.stroke();
    }
  }
  ctx.restore();
  for (const [x, y, s] of [
    [-243, -155, 5],
    [-278, -114, 3],
    [184, -244, 4],
    [250, -42, 5],
    [203, 173, 6],
    [-123, 284, 5],
    [-196, -266, 3],
    [33, 303, 3],
  ]) {
    star(x, y, s, metal);
  }
  // 两个来源位于同一条椭圆轨道上，背景随容器缩放。
  const rx = (Math.min(0.304 * w, 450) * 200) / r;
  for (const side of [-1, 1]) {
    halo(rx * side, 0, 231, 201, cyan, 0.24 * faint);
  }
  for (const [radius, depth, opacity] of [
    [1, 224, 0.48],
    [1.025, 238, 0.2],
    [1.09, 274, 0.13],
    [1.22, 337, 0.06],
  ]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * radius, depth, 0, 0, tau);
    ctx.strokeStyle = alpha(metal, opacity);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48;
    const x = rx * cos(a),
      y = 224 * sin(a);
    diamond(x, y, i % 4 === 0 ? 5 : 2, alpha(metal, i % 4 === 0 ? 0.94 : 0.56));
    if (i % 4 === 0) halo(x, y, 22, 22, metal, 0.5);
  }
  for (let i = 0; i < 1100; i++) {
    const x = (rand() - 0.5) * 2 * right,
      y = (rand() - 0.5) * 940;
    const size = rand() ** 5 * 1.25 + 0.42;
    circle(size, undefined, 1, alpha(i % 3 ? cold : metal, rand() * 0.57 * faint), x, y);
  }
  // 淡出文字背后的轨道，保留其他位置的星点。
  if (!compact) {
    ctx.globalCompositeOperation = 'destination-out';
    const labelY = Math.min(112, Math.max(72, w * 0.0725)) / 2 + 51;
    for (const side of [-1, 1]) halo(rx * side, (labelY * 200) / r, (142 * 200) / r, (63 * 200) / r, '#000000', 1);
  }
  // 外层的星图、刻度与响应来源切换的频谱。
  ctx.globalCompositeOperation = 'source-over';
  circle(292, alpha(metal, 0.17), 0.85);
  circle(254, alpha(cold, 0.27));
  circle(260, alpha(cold, 0.24), 0.7);
  circle(226, alpha(metal, 0.42), 0.7);
  ctx.save();
  for (let i = 0; i < 360; i++) {
    ctx.rotate(tau / 360);
    if (i % 30 === 0) diamond(0, -292, 4.5, metal);
    else if (i % 3 === 0) path([0, -292, 0, -(i % 15 ? 288 : 282)], alpha(metal, 0.42), 1);
    if (!(i % 5)) circle(1, undefined, 1, alpha(cold, 0.55), 0, -260);
  }
  ctx.restore();
  layer('spectrum', 580);
  ctx.save();
  for (let i = 0; i < 300; i++) {
    const theta = (tau * i) / 300;
    const k = pow(abs(sin(theta * 4 + 0.4)), 3) * 0.56 + 0.44 * pow(abs(cos(theta * 7)), 2);
    const len = (4 + rand() ** 2 * 46 + 16 * abs(cos(theta * 31))) * k;
    path([0, -212, 0, -212 - len], alpha(i % 6 ? cold : ice, 0.23 + rand() * 0.64), 1.9);
    ctx.rotate(tau / 300);
  }
  ctx.restore();
  layer('backRing', 760, 332);
  const band = gradient(ctx.createLinearGradient(-320, 0, 320, 0), [
    gold[1],
    gold[4],
    gold[3],
    gold[5],
    gold[7],
    gold[3],
    gold[4],
    gold[2],
  ]);
  function orbit(rx: number, ry: number, line: number, c: Color, front = false) {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, front ? Math.PI : tau);
    ctx.strokeStyle = c;
    ctx.lineWidth = line;
    ctx.stroke();
  }
  orbit(354, 125, 1, alpha(metal, 0.6));
  orbit(325, 112, 3.5, band);
  orbit(335, 116, 1, band);

  // 细密唱纹、斜向反射和内圈金属镶边。
  layer('record', 420);
  const alloy = gradient(ctx.createLinearGradient(-145, -195, 155, 208), gold);
  const core = gradient(ctx.createLinearGradient(-60, -85, 58, 85), gold);
  circle(204, '#020917', 5, '#040f1c');
  circle(201, alloy, 5);
  circle(194, alloy, 1.5, '#0b1b2a');
  circle(181, alloy, 1);
  for (let i = 0; i < 180; i++) {
    const theta = (i * tau) / 180;
    const d = i % 15 === 0 ? 10 : i % 3 === 0 ? 6 : 3;
    path(
      [183 * cos(theta), 183 * sin(theta), (183 + d) * cos(theta), (183 + d) * sin(theta)],
      i % 3 === 0 ? metal : alpha(metal, 0.56),
      i % 15 === 0 ? 2 : 1,
    );
  }
  const shine = ctx.createConicGradient(-0.32, 0, 0);
  for (const [i, c] of (hex
    ? [
        '#021120',
        '#082640',
        '#215375',
        '#0b324e',
        '#08203b',
        '#0f3f57',
        '#041724',
        '#0d2639',
        '#163950',
        '#081821',
        '#021120',
      ]
    : [
        '#081c34',
        '#0b365a',
        '#2a8fcd',
        '#14568e',
        '#082f55',
        '#176c9a',
        '#102944',
        '#103762',
        '#216393',
        '#0d243e',
        '#081c34',
      ]
  ).entries()) {
    shine.addColorStop(i / 10, c);
  }
  circle(177, '#020b1b', 4, shine);
  circle(173, alpha(ice, 0.43), 1.3);
  for (let i = 0; i < 38; i++) {
    circle(169 - i * 2.22, alpha(i % 6 === 0 ? ice : cold, 0.11 + rand() * 0.23), i % 6 === 0 ? 1.18 : 0.75);
    circle(168 - i * 2.22, '#03132991', 0.7);
  }
  const ref = ctx.createConicGradient(0.29, 0, 0);
  for (let i = 0; i < 2; i++) {
    for (const [pos, v] of [
      [0, 0],
      [0.06, 0.07],
      [0.085, 0.41],
      [0.09, 0.11],
      [0.16, 0],
      [0.295, 0.16],
      [0.318, 0.025],
      [0.34, 0],
      [0.47, 0],
    ]) {
      ref.addColorStop(pos + 0.5 * i, alpha(ice, v));
    }
  }
  circle(172, undefined, 0, ref);
  ctx.save();
  for (let i = 0; i < 6; i++) {
    ctx.rotate(tau / 6);
    ctx.beginPath();
    ctx.arc(0, 0, 156, 0.05, 0.35);
    ctx.strokeStyle = alpha(ice, 0.56);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 129, 0.4, 0.68);
    ctx.strokeStyle = alpha(cold, 0.75);
    ctx.lineWidth = 1;
    ctx.stroke();
    diamond(0, -156, 4, metal);
  }
  ctx.restore();
  circle(103, core, 1.6);
  circle(96, '#06152b', 7, core);
  circle(91, core, 4, '#08192e');
  circle(84, alpha(cold, 0.54), 1.5);
  const jewel = gradient(
    ctx.createRadialGradient(-14, -28, 3, 0, 0, 78),
    hex
      ? ['#1991ad', '#045677', '#022846', '#053454', '#087f99']
      : ['#55bfff', '#1763be', '#073972', '#08395b', '#3498df'],
  );
  circle(75, core, 3, jewel);
  circle(70, alpha(ice, 0.87), 1.25);
  for (let i = 0; i < 12; i++) {
    const sz = 70;
    ctx.save();
    ctx.rotate((tau * i) / 12);
    path([0, -sz, sz * 0.5, -sz * 0.866, 0, -51], alpha(i % 2 ? cold : ice, 0.11 + rand() * 0.18), 1, true);
    path([0, -51, -sz * 0.5, -sz * 0.866, 0, -sz], alpha('#021439', 0.27), 1, true);
    ctx.restore();
  }
  halo(0, 0, 78, 67, cold, 0.33);
  layer('frontRing', 760, 332);
  orbit(325, 112, 8, '#0a172775', true);
  orbit(325, 112, 4, band, true);
  orbit(325, 112, 1.2, hex ? '#fff3cf' : '#e7faff', true);
  orbit(335, 116, 0.95, band, true);
  orbit(354, 125, 0.9, alpha(metal, 0.72), true);
  for (const [p, s] of [
    [0.36, 9],
    [1.27, 14],
    [2.6, 6],
    [3.04, 10],
  ]) {
    const x = 325 * cos(p),
      y = 112 * sin(p);
    halo(x, y, 48, 13, metal, 0.4);
    star(x, y, s, metal);
  }
  layer('glints', 540, 580);
  for (const t of [-1, 1]) {
    ctx.save();
    ctx.scale(1, t);
    path([-8, 206, 0, 217, 8, 206, 0, 199, -8, 206], metal, 1.5);
    diamond(0, 207, 4, metal);
    star(0, 260, 8, cold);
    ctx.restore();
  }
  halo(-141, -143, 74, 18, ice, 0.65, -0.78);
  star(-141, -143, 8, ice);
  halo(169, 110, 66, 13, cold, 0.54, -1.03);
}

// 前后两层共享轨迹和时钟，光点转到唱片背后时被唱片本身遮住。
function Track({ front = false }: { front?: boolean }) {
  return (
    <div className={front ? 'track near' : 'track'}>
      <canvas className={front ? 'frontRing' : 'backRing'} />
      <div className="curve">
        <div className="comet">
          <span>
            <i />
          </span>
        </div>
      </div>
    </div>
  );
}

// 只淡换画布，保持页面控件可点击，暂停状态也随主题保留。
export const RecordArt = memo(function RecordArt(props: Appearance) {
  const [paused, setPaused] = useState(false);
  return (
    <AnimatePresence initial={false}>
      <RecordLayer key={props.theme} {...props} paused={paused} toggle={() => setPaused((value) => !value)} />
    </AnimatePresence>
  );
});

function RecordLayer({
  theme,
  source,
  done,
  paused,
  toggle,
}: Appearance & { paused: boolean; toggle: () => void }) {
  useLanguage();
  const stage = useRef<HTMLDivElement>(null);
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const action = paused ? t('播放唱片动画', 'Play record animation') : t('暂停唱片动画', 'Pause record animation');
  useLayoutEffect(() => {
    const container = stage.current!;
    let frame = 0;
    const repaint = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => draw(container, theme));
    };
    // 首帧先画好新纹理，后续尺寸变化合并到下一帧。
    draw(container, theme);
    let width = container.clientWidth,
      height = container.clientHeight;
    const size = new ResizeObserver(() => {
      if (width === container.clientWidth && height === container.clientHeight) return;
      width = container.clientWidth;
      height = container.clientHeight;
      repaint();
    });
    size.observe(container);

    // 浏览器回收画布或恢复页面后，已绘制的纹理可能清空，不能依赖下一次切换来补画。
    const lifetime = new AbortController();
    for (const canvas of container.querySelectorAll('canvas')) {
      canvas.addEventListener('contextrestored', repaint, { signal: lifetime.signal });
    }
    window.addEventListener(
      'pageshow',
      (e) => {
        if (e.persisted) repaint();
      },
      { signal: lifetime.signal },
    );
    return () => {
      lifetime.abort();
      cancelAnimationFrame(frame);
      size.disconnect();
    };
  }, [theme]);
  return (
    <motion.div
      className="stage"
      ref={stage}
      data-source={source}
      data-paused={paused}
      data-done={done}
      inert={!present}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.26, ease: 'easeOut' }}
    >
      <canvas className="sky" aria-hidden="true" />
      <div className="dial" aria-hidden="true">
        <div className="pulse">
          <canvas className="spectrum" />
        </div>
        <Track />
        <canvas className="record" />
        <div className="meter">
          {[17, 39, 25, 67, 45, 31, 15].map((height, i) => (
            <i
              key={i}
              style={
                {
                  height: height / 4 + '%',
                  '--rate': 1.24 + i * 0.081 + 's',
                  '--phase': -i * 0.29 + 's',
                } as CSSProperties
              }
            />
          ))}
        </div>
        <canvas className="glints" />
        <Track front />
      </div>
      {present && <button className="pause-art" aria-label={action} title={action} onClick={toggle} />}
    </motion.div>
  );
}
