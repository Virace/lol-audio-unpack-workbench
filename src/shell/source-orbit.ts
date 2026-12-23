import darkLogo from '../../public/orbit-dark.svg?raw';
import hextechLogo from '../../public/orbit-hextech.svg?raw';
import lightLogo from '../../public/orbit-light.svg?raw';

type Motion = 'wave' | 'flip';
type Attributes = Record<string, number | string>;

const tau = Math.PI * 2;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const phase = (t: number, start: number, end: number) => clamp((t - start) / (end - start));
const out = (t: number, start: number, end: number) => 1 - (1 - phase(t, start, end)) ** 3;
const pulse = (t: number, peak: number, width: number) => Math.exp(-(((t - peak) / width) ** 2));

function ease(t: number, start: number, end: number) {
  const p = phase(t, start, end);
  return p * p * (3 - 2 * p);
}

function set(node: SVGElement, attrs: Attributes) {
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
}

function add<K extends keyof SVGElementTagNameMap>(parent: SVGElement, tag: K, attrs: Attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  set(element, attrs);
  parent.append(element);
  return element;
}

function glow(defs: SVGDefsElement, id: string, color: string) {
  const gradient = add(defs, 'radialGradient', { id });
  for (const [offset, opacity] of [
    [0, 1],
    [0.12, 0.78],
    [0.38, 0.24],
    [1, 0],
  ]) {
    add(gradient, 'stop', { offset, 'stop-color': offset ? color : '#fff', 'stop-opacity': opacity });
  }
}

function arc(start: number, end: number, rx: number, ry: number) {
  const point = (a: number) => `${rx * Math.cos(a)} ${ry * Math.sin(a)}`;
  return `M${point(start)}A${rx} ${ry} 0 0 ${end > start ? 1 : 0} ${point(end)}`;
}

// 声波只表示切入媒体库。用三条分色路径绘制整圈，无需解码音频或访问播放器。
function spectrum(parent: SVGGElement) {
  const group = add(parent, 'g', { 'stroke-linecap': 'round', fill: 'none' });
  const paths = ['var(--flare)', 'var(--gleam)', '#fff'].map((stroke, i) =>
    add(group, 'path', { stroke, 'stroke-width': [5, 4.5, 3][i] }),
  );
  const bars = Array.from({ length: 144 }, (_, i) => {
    const a = (tau * i) / 144;
    const x = Math.cos(a);
    return { a, x, y: Math.sin(a), color: i % 9 === 0 ? 2 : x < 0 ? 0 : 1 };
  });
  return (t: number, rx: number, ry: number, strength: number) => {
    set(group, { opacity: strength });
    if (!strength) return;
    const lines = ['', '', ''];
    for (const { a, x, y, color } of bars) {
      const level =
        Math.sin(3 * a - t * 17) * 0.58 + Math.cos(7 * a + t * 24) * 0.27 + Math.cos(19 * a - t * 25) * 0.15;
      const height = strength * (8 + 73 * level * level + 16 * Math.sin(a * 5 + t * 31) ** 2);
      const startX = (x * (rx - height * 0.36)).toFixed(2);
      const startY = (y * (ry - height * 0.36)).toFixed(2);
      lines[color] += `M${startX} ${startY}l${(x * height).toFixed(2)} ${(y * height).toFixed(2)}`;
    }
    paths.forEach((path, i) => set(path, { d: lines[i] }));
  };
}

function star(parent: SVGGElement, shape: SVGGElement, i: number, wave: boolean, settle: number) {
  const direction = wave ? 1 : -1;
  const follows = (i === 0) === wave;
  const end = settle - (follows ? 0 : 0.061);
  // 两颗星在原图上分别停在椭圆的 119° 和 61°。星芒的朝向独立于轨道的倾角。
  const home = ((i ? 61 : 119) * Math.PI) / 180;
  const trail = add(parent, 'g', { 'stroke-linecap': 'round', fill: 'none' });
  const segments = Array.from({ length: 14 }, (_, j) =>
    add(trail, 'path', {
      stroke: j > 9 ? '#fff' : i ? 'var(--flare)' : 'var(--gleam)',
      'stroke-width': 1 + j * 0.66,
      opacity: (j / 14) ** 1.7,
    }),
  );
  const head = add(parent, 'g');
  const haze = add(head, 'circle', { stroke: 'none', r: 108, fill: i ? 'url(#orbitCool)' : 'url(#orbitWarm)' });
  const streak = add(head, 'ellipse', { stroke: 'none', rx: 118, ry: 6, fill: 'url(#orbitWarm)' });
  const light = shape.previousElementSibling;
  if (light instanceof SVGCircleElement) {
    set(light, { cx: 0, cy: 0 });
    head.append(light);
  }
  head.append(shape);

  return (t: number, rx: number, ry: number, angle: number, side: number) => {
    const flight = ease(t, follows ? 0.063 : 0.018, end);
    const a = home + direction * (1 - flight) * tau * (wave ? 0.79 : 0.96);
    const shine = pulse(t, end + 0.004, 0.054);
    const moving = Math.sin(flight * Math.PI);
    const near = clamp(0.51 + side * Math.sin(a) * 0.54);
    const step = (direction * (wave ? 1.03 : 1.32) * moving) / segments.length;
    set(trail, { opacity: moving });
    if (moving > 0.001)
      segments.forEach((path, j) => {
        const start = a + (segments.length - j) * step;
        set(path, { d: arc(start, start - step, rx, ry) });
      });
    const size = 1 + (0.35 * near - 0.13) * moving + shine * 0.44;
    set(head, {
      transform: `translate(${rx * Math.cos(a)} ${ry * Math.sin(a)}) rotate(${-angle}) scale(${size})`,
    });
    set(haze, { opacity: clamp(moving + shine * 0.95) });
    set(streak, { opacity: shine * 0.91 });
    set(shape, { transform: `rotate(${direction * (1 - flight) * 130})` });
  };
}

function accents(parent: SVGGElement, wave: boolean, settle: number, sparkle: string) {
  const direction = wave ? 1 : -1;
  const ripples = ['var(--flare)', 'var(--gleam)'].map((stroke, i) =>
    add(parent, 'circle', { fill: 'none', stroke, 'stroke-width': i ? 1.4 : 2.2 }),
  );
  const fan = add(parent, 'g', { fill: 'none', 'stroke-linecap': 'round' });
  const arcs = Array.from({ length: 4 }, (_, i) =>
    add(fan, 'path', {
      stroke: i % 2 ? 'var(--gleam)' : 'var(--flare)',
      'stroke-width': i % 2 ? 1.6 : 3,
    }),
  );
  const dust = add(parent, 'g');
  const sparks = Array.from({ length: wave ? 32 : 25 }, (_, i) => {
    const fill = i % 3 ? 'var(--gleam)' : 'var(--flare)';
    return i % 5 ? add(dust, 'circle', { r: 1.3 + (i % 3) * 0.9, fill }) : add(dust, 'path', { d: sparkle, fill });
  });
  return (t: number, turn: number, bloom: number, impact: number) => {
    ripples.forEach((circle, i) => {
      const p = phase(t, settle - 0.115 + i * 0.052, 0.976);
      set(circle, {
        r: 210 + (wave ? 603 : 255) * out(p, 0, 1),
        opacity: (wave ? 0.69 : 0.46) * Math.sin(Math.sqrt(p) * Math.PI) * (1 - p),
      });
    });
    const opacity = ease(t, 0.047, 0.239) * (1 - ease(t, 0.39, settle + 0.05));
    set(fan, { opacity: opacity * 0.77 });
    arcs.forEach((path, i) => {
      const r = 222 + 18 * i + (wave ? 94 : 113) * bloom;
      const a = direction * (turn * (i % 2 ? -4 : 4) + i * 1.65 + 0.6);
      set(path, { d: arc(a, a + 0.52 + 0.65 * bloom, r, r) });
    });
    set(dust, { opacity: clamp(opacity + 0.52 * impact) });
    sparks.forEach((spark, i) => {
      const p = phase(t, 0.052 + ((i * 11) % 19) * 0.012, 0.7 + ((i * 7) % 15) * 0.009);
      const intensity = Math.sin(Math.PI * p);
      const r = 225 + (34 + ((i * 27) % 119)) * out(p, 0, 1);
      const a = i * 2.39996 + direction * (0.75 * p - 0.6);
      const size = (i % 5 ? 0.92 : 0.27) * intensity;
      set(spark, {
        transform: `translate(${r * Math.cos(a)} ${r * Math.sin(a) * 0.87}) scale(${size})`,
        opacity: intensity * (0.65 + 0.32 * Math.sin(i * 67 + t * 29)),
      });
    });
  };
}

// 只解析随工作台打包的本地 SVG。每次播放创建独立图层，顶栏与页签仍使用原图。
export function createOrbit(motion: Motion) {
  const theme = document.body.dataset.theme;
  const logo = theme === 'light' ? lightLogo : theme === 'dark' ? darkLogo : hextechLogo;
  const art = new DOMParser().parseFromString(logo, 'image/svg+xml');
  const svg = document.importNode(art.querySelector('svg')!, true);
  const defs = svg.querySelector('defs')!;
  glow(defs, 'orbitCool', 'var(--flare)');
  glow(defs, 'orbitWarm', 'var(--gleam)');

  const wave = motion === 'wave';
  const direction = wave ? 1 : -1;
  const settle = wave ? 0.707 : 0.648;
  const record = svg.querySelector<SVGGElement>('#record')!;
  const scene = record.parentElement!;
  const orbit = svg.querySelector<SVGGElement>('#orbit')!;
  const lights = svg.querySelector<SVGGElement>('#lights')!;
  const rotor = orbit.querySelector('g')!;
  const clip = defs.querySelector('#orbitClip path')!;
  const ring = rotor.querySelector('g')!;
  const bands = ring.querySelectorAll('ellipse');
  const under = add(svg, 'g', { transform: 'translate(256 256)' });
  scene.insertBefore(under, record);
  const drawAccents = accents(under, wave, settle, lights.querySelector('path')!.getAttribute('d')!);

  // 三套主题的唱片上，直接子路径共同组成播放键。唱片旋转时播放键始终朝右。
  const button = add(record, 'g');
  button.append(...record.querySelectorAll(':scope > path'));
  const echo = add(ring, 'g', { fill: 'none', 'stroke-linecap': 'round' });
  const echoes = ['var(--flare)', 'var(--gleam)'].map((stroke, i) =>
    add(echo, 'ellipse', {
      stroke,
      'stroke-width': i ? 1.6 : 2.6,
      'stroke-dasharray': i ? '4 11 94 280' : '145 96 4 10 6 178',
    }),
  );
  const drawSpectrum = wave ? spectrum(ring) : undefined;
  ring.append(lights);
  const stars = Array.from(lights.querySelectorAll('g'), (shape, i) => star(lights, shape, i, wave, settle));
  const sweep = add(svg, 'g');
  scene.append(sweep);
  add(sweep, 'circle', { r: 78, fill: 'url(#orbitCool)' });
  add(sweep, 'ellipse', { rx: 160, ry: 4, fill: 'url(#orbitWarm)' });

  function draw(t: number) {
    const enter = out(t, 0.012, 0.255);
    const leave = ease(t, 0.765, 1);
    const turn = ease(t, 0.035, settle);
    const impact = pulse(t, settle - 0.037, 0.072);
    const opening = pulse(t, 0.302, 0.141);
    const scale =
      (0.62 + 0.38 * enter + 0.032 * pulse(t, 0.236, 0.058) + impact * 0.024) *
      (1 + leave * (wave ? 0.16 : 0.065));
    const disc = wave ? 0.88 + 0.12 * ease(t, 0.39, 0.64) : 1 - 0.115 * opening;
    const spin = direction * (wave ? 255 : 192) * (turn - 1);
    scene.setAttribute(
      'transform',
      `translate(256 ${256 + 18 * (1 - enter) - leave * 5}) scale(${scale * 0.958}) translate(-256 -256)`,
    );
    set(record, { transform: `translate(256 256) scale(${disc}) rotate(${spin}) translate(-256 -256)` });
    set(button, {
      transform: `translate(256 256) rotate(${-spin}) scale(${1 + impact * 0.05}) translate(-256 -256)`,
    });

    // 以原图的 276 × 116 半轴为终点。翻面经过正圆时交换前后半环，裁剪范围覆盖展开的星芒。
    const rx = 276 + (wave ? 96 * (1 - ease(t, 0.35, 0.702)) : 68 * opening);
    const ry = wave ? 205 - 89 * ease(t, 0.25, 0.7) : Math.cos((2 * turn - 1) * Math.acos(116 / 276)) * rx;
    const angle = -33 + (wave ? 40 * (1 - ease(t, 0.26, 0.695)) : 108 * (1 - turn) - 4.2 * pulse(t, 0.55, 0.055));
    const side = !wave && turn < 0.5 ? -1 : 1;
    const r = 213 * disc;
    clip.setAttribute('d', `M-800 -800H800V800H-800Z M${r} 0A${r} ${r} 0 0 ${side < 0 ? 1 : 0} ${-r} 0Z`);
    set(rotor, { transform: `translate(256 256) rotate(${angle})` });
    const bloom = Math.sin(turn * Math.PI);
    const strength = wave ? 1 - ease(t, 0.4, 0.684) : 0;
    set(orbit, { opacity: out(t, 0.026, 0.182) });
    bands.forEach((band) => set(band, { rx, ry, opacity: 1 - 0.81 * strength }));
    set(echo, { opacity: 0.74 * bloom });
    echoes.forEach((el, i) => {
      const offset = (i ? 1 : -1) * (15 + 26 * bloom);
      set(el, { rx: rx + offset, ry: ry + offset, 'stroke-dashoffset': (i ? 1 : -1) * direction * turn * 880 });
    });
    drawSpectrum?.(t, rx, ry, strength);
    for (const drawStar of stars) drawStar(t, rx, ry, angle, side);
    drawAccents(t, turn, bloom, impact);
    const a = -Math.PI / 2 + direction * (turn - 0.64) * 3.76;
    set(sweep, {
      transform: `translate(${256 + 201 * disc * Math.cos(a)} ${256 + 201 * disc * Math.sin(a)})`,
      opacity: bloom * 0.78,
    });
  }
  return { svg, draw };
}
