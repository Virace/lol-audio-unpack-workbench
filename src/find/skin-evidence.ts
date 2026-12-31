import { audioEvidence } from '../skins/skin-model';
import { loadSkinSharing, subjectReview } from '../skins/skin-session';
import type { SourceModel } from './find-source';

// 媒体可以先就绪。只有目标皮肤有明确的核对结果，才能按归属标记音频和事件。
export function markSharing(current: SourceModel) {
  const { sharing, entry, classic, scope, numbers } = current;
  if (!sharing) return;
  const skin = numbers[0];
  const special = !!entry.special || classic?.id === scope.champion;
  const link = special ? current.sharingReview?.snapshot().family?.links?.find((l) => l.skin === skin) : undefined;
  current.noIndependent = audioEvidence(skin, sharing, special, link).repeat;
  if (special) return;
  const overlap = sharing.overlap?.[skin];
  if (!overlap && !current.noIndependent) return;
  current.inherited = true;
  for (const track of current.tracks) {
    track.partial = !!overlap;
    track.inherited = !overlap || overlap.paths.some((path) => track.source.endsWith('/' + path));
  }
  if (overlap) {
    const parents = new Set(overlap.events.map((event) => JSON.stringify(event)));
    current.parentEvents = parents;
    for (const e of current.events) e.fromParent = parents.has(JSON.stringify([e.category, e.name, e.hash]));
  }
}

export function watchSharing(current: SourceModel, onReady: () => void) {
  const { signal, scope, numbers } = current;
  if (numbers.length !== 1 || !numbers[0]) return;
  const review = subjectReview(current);
  if (!review) return;
  current.sharingReview = review;
  const update = () => {
    const { family } = review.snapshot();
    const side = family?.ordinary.alias === scope.champion ? family?.ordinary : family?.classic;
    const evidence = side?.sharing;
    if (signal.aborted || side?.alias !== scope.champion || !Array.isArray(evidence?.independent[numbers[0]]))
      return;
    unsubscribe();
    current.sharing = evidence;
    if (current.stamp) {
      markSharing(current);
      onReady();
    }
  };
  const unsubscribe = review.subscribe(update);
  signal.addEventListener('abort', unsubscribe, { once: true });
  update();
  // 保留订阅，失败或不完整时由核对组件显示原因，手动重试后补上同一目录的标识。
  if (!current.sharing) void loadSkinSharing(current).catch(() => {});
}
