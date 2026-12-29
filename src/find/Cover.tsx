import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { t, useLanguage } from '../shared/i18n';
import { mode, searchMode } from '../shared/navigation';
import { has } from '../shared/runtime';
import { errorText } from '../shared/http';
import { dialogSignal } from '../shared/dialog';
import { Icon } from '../shared/Icon';
import { ReadFeedback } from '../shared/ReadFeedback';
import type { Track } from '../shared/track-types';
import { retryCover, showCover, useCoverStatus } from '../shell/Studio';
import { SkinArrows } from '../skins/SkinGallery';
import { PictureFeedback } from '../skins/SkinFeedback';
import { SkinBadges } from '../skins/SkinRows';
import { nameOf, type Skin } from '../skins/skin-model';
import { loadSkinSharing, subjectReview, useReview } from '../skins/skin-session';
import type { Search } from './search-session';

const coverControls = document.getElementById('cover-controls')!;
const controls = createRoot(coverControls);
type ChangeSkin = (skin: number) => void;

function CoverFeedback() {
  return <PictureFeedback status={useCoverStatus()} view="cover" retry={retryCover} />;
}

function SkinCover({ model, current, change }: { model: Search; current: Skin; change: ChangeSkin }) {
  useLanguage();
  const lock = useRef<AbortSignal | null>(null);
  const [pending, setPending] = useState<AbortSignal>();
  const { scope, skins, signal } = model;
  const state = useReview(subjectReview(model));
  const { family } = state;
  const side = family?.ordinary.alias === scope.champion ? family?.ordinary : family?.classic;
  const sharing = side?.sharing ?? model.sharing;
  const { skin } = current;
  const title = nameOf(current);
  const classic = model.classic?.id === scope.champion;

  async function step(delta: number, retry = false) {
    if (lock.current === signal || signal.aborted) return;
    const dialog = dialogSignal();
    let evidence = sharing;
    if (retry || state.phase === 'idle' || state.phase === 'loading') {
      lock.current = signal;
      setPending(signal);
      try {
        evidence = await loadSkinSharing(model, retry);
      } catch {
        // 本次翻页不猜测目标。失败原因和重试入口随核对状态留在当前封面。
        return;
      } finally {
        if (lock.current === signal) {
          lock.current = null;
          setPending(undefined);
        }
      }
    } else if (state.phase === 'failed') evidence = undefined;
    if (
      !delta ||
      signal.aborted ||
      model.review ||
      mode !== 'find' ||
      searchMode !== 'find' ||
      dialog !== dialogSignal() ||
      document.querySelector('dialog[open]')
    )
      return;
    // 手动选中的共用款仍可作为起点。只跳过已核实没有独立音频的款式。
    const links = subjectReview(model)?.snapshot().family?.links;
    const available = (s: Skin) =>
      classic
        ? links?.find((link) => link.skin === s.skin)?.unique_positions !== 0
        : !s.skin || evidence?.independent[s.skin]?.length !== 0;
    const unique = skins.filter(available);
    const choices = classic || unique.length > 1 ? skins.filter((s) => s === current || available(s)) : skins;
    if (choices.length < 2) return;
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
      <div className="cover-caption">
        <strong title={title} aria-live="polite">
          {title}
        </strong>
        <div className="skin-tags">
          {state.phase === 'loading' ? (
            <span className="cover-check">
              <span role="status">{t('正在核对独立音频', 'Checking unique audio')}</span>
              {state.signal && <ReadFeedback signal={state.signal} layout="caption" />}
            </span>
          ) : (
            state.phase !== 'failed' && (
              <SkinBadges
                skin={skin}
                classic={classic}
                special={model.entry.special}
                shared={!classic && sharing?.independent[skin]?.length === 0 ? sharing.shared[skin] : undefined}
                types={
                  classic
                    ? family?.links?.find((link) => link.skin === skin)?.independent
                    : sharing?.independent[skin]
                }
                art
              />
            )
          )}
          {(state.phase === 'failed' || state.phase === 'partial') && (
            <button
              className="badge b-CTRL cover-check"
              title={
                state.phase === 'failed'
                  ? errorText(state.error)
                  : t('部分款式未核实', 'Some skins are unverified')
              }
              onClick={() => void step(0, true)}
            >
              <Icon name="refresh" size={13} />
              {state.phase === 'failed'
                ? t('逐款翻页 · 重试核对', 'All skins · Retry check')
                : t('重新核对', 'Check again')}
            </button>
          )}
        </div>
      </div>
      {skins.length > 1 && (
        <div className="skin-pages">
          <SkinArrows step={step} waiting={pending === signal} />
        </div>
      )}
    </div>
  );
}

export function renderCover(model?: Search, selected?: Track, change?: ChangeSkin) {
  if (!has('cover')) return;
  // 切库时保留当前游戏试听的封面和播放器位置，库内不读游戏图，也不允许在旧图上换肤。
  coverControls.inert = searchMode === 'favorites';
  if (coverControls.inert && model && !model.signal.aborted && selected) return;
  if (!model || coverControls.inert || model.entry.unavailable || model.signal.aborted) {
    controls.render(null);
    return showCover(null);
  }
  // 清单可能跨英雄，按快照展示封面，不把当时的来源当成当前可切换的皮肤目录。
  const snapshot = selected?.version ? selected : undefined;
  const { scope } = snapshot ?? model;
  if (!scope.client && !(scope.source_ref && scope.source_stamp)) {
    controls.render(null);
    return showCover(null);
  }
  const single = scope.champion && !snapshot?.lobby && scope.skin_ids?.length === 1;
  const current =
    single && !model.review && !model.mixed && !snapshot
      ? model.skins.find((s) => s.skin === model.numbers[0])
      : undefined;
  controls.render(
    <>
      {current && change && <SkinCover model={model} current={current} change={change} />}
      <CoverFeedback />
    </>,
  );
  // 地图的音频凭据不含资料包，背景交给服务端按资料包身份复用。
  if (scope.map && scope.map > 0) return showCover({ ...scope, map: scope.map }, model.signal);
  if (!single || !scope.champion) return showCover(null);
  const hero = { ...scope, champion: scope.champion };
  return showCover(
    current && has('skinArt') ? { ...hero, skin_ids: [current.skin], skin_art: 'centered' } : hero,
    model.signal,
  );
}
