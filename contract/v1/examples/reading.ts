import type { Backend, CallContext, OpenInput } from '../index';

/** 使用已授权的目录或已检测的清单。每次调用由宿主提供新的请求号和正确的取消信号。 */
export async function confirmSource(
  backend: Backend,
  input: OpenInput,
  context: () => CallContext,
  releaseContext: () => CallContext,
) {
  const { features = [] } = (await backend.describe(context())).capabilities;
  const read = () => {
    const ctx = context();
    if (features.includes('readProgress'))
      ctx.onReadProgress = ({ phase, received_bytes }) => console.log(phase, received_bytes);
    return ctx;
  };
  if (!features.includes('prepareSource')) return backend.open(input, read());
  const { preparation, source } = await backend.prepareSource!(input, read());
  try {
    if (source.source_ref !== input.source_ref || (input.locale && source.locale !== input.locale))
      throw new Error('候选来源已变化。');
    const hero = source.entries.find((row) => row.group === 'champion' && row.number);
    if (hero && source.metadata_locale) {
      const image = await backend.preparedPortrait!({ preparation, champion: hero.id }, read());
      if (image.byteLength) console.log(hero.id, image.byteLength);
    }
    return await backend.open(input, { ...read(), preparation });
  } finally {
    // 释放使用独立的清理信号。关闭窗口时由提供方 close 兜底。
    await backend.discardPreparation!({ preparation }, releaseContext());
  }
}
