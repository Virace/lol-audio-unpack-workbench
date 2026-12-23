import type { CallContext, OpenInput } from '../../contract/v1';
import { t } from '../shared/i18n';
import { backend, fromSource } from '../shared/runtime';

// 初次选择和重新选配音都需要核对后端实际打开的来源及语言。
export async function openSource(input: OpenInput, ctx: CallContext) {
  ctx.signal.throwIfAborted();
  const result = await backend.open(input, ctx);
  ctx.signal.throwIfAborted();
  if (result.source_ref !== input.source_ref || (input.locale && result.locale !== input.locale))
    throw new Error(
      t('来源或音频语言发生变化，请重新选择。', 'The source or audio language changed. Choose again.'),
    );
  return fromSource(result);
}
