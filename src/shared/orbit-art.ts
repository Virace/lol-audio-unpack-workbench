import darkLogo from '../../public/orbit-dark.svg?raw';
import hextechLogo from '../../public/orbit-hextech.svg?raw';
import lightLogo from '../../public/orbit-light.svg?raw';

let instance = 0;

// 两种动效可能同时出现。为每一份本地原图隔离渐变、裁剪和图层编号。
export function orbitLayers() {
  const theme = document.body.dataset.theme;
  const logo = theme === 'light' ? lightLogo : theme === 'dark' ? darkLogo : hextechLogo;
  const prefix = 'lau-orbit-' + ++instance + '-';
  const scoped = logo.replaceAll('id="', 'id="' + prefix).replaceAll('url(#', 'url(#' + prefix);
  const art = new DOMParser().parseFromString(scoped, 'image/svg+xml');
  const svg = document.importNode(art.querySelector('svg')!, true);
  const layer = (name: string) => svg.querySelector<SVGGElement>('#' + prefix + name)!;
  const record = layer('record');
  const orbit = layer('orbit');
  const lights = layer('lights');
  const rotor = orbit.querySelector('g')!;
  const ring = rotor.querySelector('g')!;
  const clip = svg.querySelector('#' + prefix + 'orbitClip path')!;
  // 三套主题中，唱片的直接子路径共同组成播放键。把它与旋转的盘面分开。
  const button = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  button.append(...record.querySelectorAll(':scope > path'));
  record.append(button);
  return { svg, record, button, orbit, lights, rotor, ring, clip };
}

// 海克斯的星芒还带有光晕。移动时两者共用同一个局部原点。
export function centerStar(shape: SVGGElement) {
  const light = shape.previousElementSibling;
  if (light instanceof SVGCircleElement) {
    light.setAttribute('cx', '0');
    light.setAttribute('cy', '0');
    shape.prepend(light);
  }
}

export function waitingOrbit(reduced: boolean) {
  const { svg, record, button, lights, ring } = orbitLayers();
  if (reduced) return svg;
  record.after(button);
  record.classList.add('spinning-record');
  // 星星在原星环的裁剪层中运动，经过背面时被盘面遮住。
  ring.append(lights);
  for (const star of lights.querySelectorAll('g')) {
    centerStar(star);
    star.removeAttribute('transform');
    star.classList.add('orbit-star');
  }
  return svg;
}
