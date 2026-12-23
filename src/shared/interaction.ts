const reveals = new WeakMap<Element, Animation>();
export function revealChange(element: Element | null) {
  if (!element) return;
  reveals.get(element)?.cancel();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const animation = element.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 170, easing: 'ease-out' });
  reveals.set(element, animation);
}

export type SoundHighlight = (row: Element) => (() => void) | undefined;

// 定位请求随目标行挂载才生效。虚拟列表滚出后再次挂载同一行时，不重复闪烁。
export function locationHighlight(): SoundHighlight {
  let shown = false;
  return (row) => {
    if (shown) return;
    shown = true;
    const accent = {
      backgroundColor: 'color-mix(in srgb, var(--play-accent) 24%, var(--active-bg))',
      boxShadow: 'inset 4px 0 var(--play-accent)',
    };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation = row.animate(
      reduce ? [accent, accent] : [{}, { ...accent, offset: 0.14 }, { ...accent, offset: 0.3 }, {}],
      { duration: reduce ? 550 : 850, easing: 'ease-out' },
    );
    return () => animation.cancel();
  };
}

// 只移动选中底色。容器重新显示或改变尺寸时直接对齐，连续点击由 CSS 从当前位置接续。
export function placeChoice(group: HTMLElement, slide: boolean) {
  const active = group.querySelector<HTMLElement>(':scope > .active');
  if (!active?.offsetWidth) {
    group.classList.remove('has-choice', 'sliding');
    return;
  }
  const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = active;
  group.classList.toggle('sliding', slide);
  group.style.setProperty('--choice-x', x + 'px');
  group.style.setProperty('--choice-y', y + 'px');
  group.style.setProperty('--choice-width', width + 'px');
  group.style.setProperty('--choice-height', height + 'px');
  group.classList.add('has-choice');
}

const tooltip = document.createElement('div');
tooltip.id = 'control-tip';
tooltip.setAttribute('role', 'tooltip');
tooltip.popover = 'manual';
document.body.append(tooltip);
let target: HTMLElement | null = null;
let timer: number | undefined;
const changed = new MutationObserver(paint);
function hide() {
  clearTimeout(timer);
  changed.disconnect();
  target = null;
  if (tooltip.matches(':popover-open')) tooltip.hidePopover();
}
function paint() {
  if (!target?.isConnected || !target.dataset.tip || !target.offsetWidth) return hide();
  tooltip.toggleAttribute('data-locked', target.getAttribute('aria-disabled') === 'true');
  tooltip.textContent = target.dataset.tip;
  if (!tooltip.matches(':popover-open')) tooltip.showPopover();
  const rect = target.getBoundingClientRect();
  const x = rect.left + (rect.width - tooltip.offsetWidth) / 2;
  const y = rect.top - tooltip.offsetHeight - 8;
  tooltip.style.left = Math.max(6, Math.min(innerWidth - tooltip.offsetWidth - 6, x)) + 'px';
  tooltip.style.top =
    Math.max(6, Math.min(innerHeight - tooltip.offsetHeight - 6, y < 6 ? rect.bottom + 8 : y)) + 'px';
  changed.observe(target, { attributes: true, attributeFilter: ['data-tip'] });
}
export function showControlTip(element: HTMLElement) {
  hide();
  target = element;
  paint();
}
document.addEventListener('pointerdown', (e) => {
  if (target && e.target instanceof Node && !target.contains(e.target)) hide();
});
function requestTip(event: PointerEvent | FocusEvent) {
  const next = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
  if (target === next) return;
  hide();
  if (!next || ('pointerType' in event && event.pointerType === 'touch')) return;
  target = next;
  timer = window.setTimeout(paint, event.type === 'focusin' ? 0 : 170);
}
document.addEventListener('pointerover', requestTip);
document.addEventListener('focusin', (e) => {
  if (e.target instanceof Element && e.target.matches(':focus-visible')) requestTip(e);
});
document.addEventListener('pointerout', (e) => {
  if (target && (!(e.relatedTarget instanceof Node) || !target.contains(e.relatedTarget))) hide();
});
document.addEventListener('focusout', hide);
document.addEventListener('keydown', hide);
document.addEventListener('contextmenu', (event) => {
  hide();
  if (!(event.target instanceof Element)) return;
  if (
    !event.target.closest('textarea,input:not([type]),input:is([type=text],[type=search],[type=number])') &&
    !(event.target instanceof HTMLElement && event.target.isContentEditable)
  )
    event.preventDefault();
});
document.addEventListener('dragstart', (event) => {
  if (event.target instanceof Element && event.target.closest('img')) event.preventDefault();
});
document.addEventListener(
  'scroll',
  (e) => {
    if (target && e.target instanceof Node && e.target.contains(target)) hide();
  },
  true,
);
document.addEventListener('close', hide, true);
window.addEventListener('blur', hide);
window.addEventListener('resize', hide);
