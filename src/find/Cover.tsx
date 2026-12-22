import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { t, useLanguage } from '../shared/i18n';
import { mode, searchMode } from '../shared/navigation';
import { has } from '../shared/runtime';
import type { Track } from '../shared/track-types';
import { showCover } from '../shell/Studio';
import { SkinArrows } from '../skins/SkinGallery';
import { SkinBadges } from '../skins/SkinRows';
import { nameOf, type Skin } from '../skins/skin-model';
import { loadSkinSharing } from '../skins/skins';
import type { Search } from './search-session';

const controls = createRoot(document.getElementById('cover-controls')!);
type ChangeSkin = (skin: number) => void;

function SkinCover({ model, current, change }: { model: Search; current: Skin; change: ChangeSkin }) {
  useLanguage();
  const pending = useRef(false);
  const { scope, sharing, skins, signal } = model;
  const { skin } = current;
  const title = nameOf(current);
  const classic = model.classic?.id === scope.champion;

  async function step(delta: number) {
    if (pending.current || signal.aborted) return;
    pending.current = true;
    const evidence = await loadSkinSharing(model);
    pending.current = false;
    if (signal.aborted || model.review || mode !== 'find' || document.querySelector('dialog[open]')) return;
    // 手动选中的共用款仍可作为起点。只跳过已核实没有独立音频的款式。
    const available = (s: Skin) => !s.skin || evidence?.independent[s.skin]?.length !== 0;
    const choices =
      skins.filter(available).length > 1 ? skins.filter((s) => s === current || available(s)) : skins;
    const index = choices.indexOf(current);
    change(choices[(index + delta + choices.length) % choices.length].skin);
  }

  return (
    <div
      className="cover-skin"
      role="group"
      aria-label={t('当前皮肤', 'Current skin')}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          void step(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
    >
      <div aria-live="polite" aria-atomic="true">
        <div className="cover-caption" key={scope.champion + '-' + skin}>
          <strong title={title}>{title}</strong>
          <div className="skin-tags">
            <SkinBadges
              skin={skin}
              classic={classic}
              special={model.entry.special}
              shared={sharing?.shared[skin]}
              types={sharing?.independent[skin]}
              art
            />
          </div>
        </div>
      </div>
      {skins.length > 1 && (
        <div className="skin-pages">
          <SkinArrows step={step} />
        </div>
      )}
    </div>
  );
}

export function renderCover(model: Search, selected: Track | undefined, change: ChangeSkin) {
  if (!has('cover')) return;
  if (searchMode === 'favorites' || model.entry.unavailable || model.signal.aborted) {
    controls.render(null);
    return showCover(null);
  }
  // 清单可能跨英雄，按快照展示封面，不把当时的来源当成当前可切换的皮肤目录。
  const snapshot = selected?.version ? selected : undefined;
  const { scope, stamp } = snapshot ?? model;
  const single = scope.champion && !snapshot?.lobby && scope.skin_ids?.length === 1;
  const current =
    single && !model.review && !model.mixed && !snapshot
      ? model.skins.find((s) => s.skin === model.numbers[0])
      : undefined;
  controls.render(current ? <SkinCover model={model} current={current} change={change} /> : null);
  // 地图的音频凭据不含资料包，背景交给服务端按资料包身份复用。
  if (scope.map && scope.map > 0) return showCover({ ...scope, map: scope.map }, model.signal);
  if (!single || !scope.champion) return showCover(null);
  const hero = { ...scope, champion: scope.champion };
  return showCover(
    current && has('skinArt') ? { ...hero, skin_ids: [current.skin], skin_art: 'centered' } : hero,
    model.signal,
    stamp,
  );
}
