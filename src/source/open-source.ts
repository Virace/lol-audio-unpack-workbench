import type { Opened, OpenInput } from '../../contract/v1';
import { t } from '../shared/i18n';
import { backend, context, fromSource, has, lifetime } from '../shared/runtime';
import { readCall } from '../shared/read-progress';
import { imageBlob } from '../shared/operations';
import { PortraitBatch, type PortraitRead } from '../shared/portrait-batch';
import type { CheckedManifest, Source } from '../shared/game-source';
import { withManifest, type SourceProps } from './manifest-session';

export type OpenRequest = Pick<SourceProps, 'attach' | 'storage'> & {
  input: OpenInput;
  manifest?: CheckedManifest;
  active: boolean;
  signal: AbortSignal;
};
export type Preparation = {
  stage: 'open' | 'roster' | 'portraits' | 'commit';
  source?: Source;
  batch?: PortraitBatch;
  enter?: () => void;
  canCancel: boolean;
};
type Update = (state: Preparation) => void;

export const preloadWorkspace = () => import('../app');

// 初次选择和重新选配音都需要核对后端实际打开的来源及语言。
function checked(input: OpenInput, result: Opened) {
  if (result.source_ref !== input.source_ref || (input.locale && result.locale !== input.locale))
    throw new Error(
      t('来源或音频语言发生变化，请重新选择。', 'The source or audio language changed. Choose again.'),
    );
  return fromSource(result);
}

function portraitReader(source: Source, preparation?: string): PortraitRead {
  return async (champion, signal, group) => {
    const ctx = context(signal, preparation ? 'preparedPortrait' : 'portrait', group);
    const value = await readCall(ctx, () =>
      preparation
        ? backend.preparedPortrait!({ preparation, champion }, ctx)
        : backend.extensions!.portrait!({ ...source.scope, champion }, ctx),
    );
    return imageBlob(value);
  };
}

function waitForPortraits(batch: PortraitBatch, source: Source, signal: AbortSignal, update: Update) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    function finish() {
      stop();
      signal.removeEventListener('abort', finish);
      if (signal.aborted) reject(signal.reason);
      else resolve();
    }
    const stop = batch.subscribe(() => {
      const { completed, total } = batch.state();
      if (completed === total) finish();
    });
    signal.addEventListener('abort', finish, { once: true });
    update({ stage: 'portraits', source, batch, enter: finish, canCancel: true });
    batch.start();
  });
}

// 让浏览器先绘出准备阶段，再开始动态模块求值和名单处理。后台标签页不依赖动画帧推进。
const painted = () =>
  new Promise<void>((resolve) => {
    if (document.hidden) return resolve();
    const fallback = window.setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      clearTimeout(fallback);
      window.setTimeout(resolve, 0);
    });
  });

export async function openSource(request: OpenRequest, update: Update) {
  const { input, manifest, storage, signal, active, attach } = request;
  const staged = has('prepareSource');
  const mayWait = staged || !active;
  let preparation: string | undefined;
  let batch: PortraitBatch | undefined;
  let attached = false;
  let remaining: Promise<unknown> | undefined;
  update({ stage: 'open', canCancel: true });
  await painted();
  signal.throwIfAborted();
  const workspace = preloadWorkspace();
  void workspace.catch(() => {});
  async function commit() {
    const ctx = context(signal, 'open');
    if (preparation) ctx.preparation = preparation;
    return readCall(ctx, async () => checked(input, await backend.open(input, ctx)));
  }
  try {
    let source: Source;
    if (staged) {
      const ctx = context(signal, 'prepareSource');
      source = await readCall(ctx, async () => {
        const value = await backend.prepareSource!(input, ctx);
        // 即使提供方晚于取消才返回，也要回收刚取得的候选。
        if (typeof value?.preparation === 'string') preparation = value.preparation;
        if (!preparation)
          throw new Error(
            t('未取得准备凭据，请重新检测。', 'Missing preparation handle. Check the source again.'),
          );
        return checked(input, value.source);
      });
    } else {
      // 无准备能力时，已有会话在 open 成功后就失效。先完成模块加载，提交后直接交接。
      await workspace;
      source = await commit();
    }
    update({ stage: 'roster', source, canCancel: mayWait });
    if (mayWait) await painted();
    const [{ prepareRoster }] = await Promise.all([import('../find/roster-model'), workspace]);
    signal.throwIfAborted();
    const entries = prepareRoster(source);
    const keys = [...new Set(entries.filter((entry) => entry.number).map((entry) => entry.id))];
    if (keys.length && has('portraits') && (!manifest || manifest.lcu || source.metadata_locale)) {
      // 初始标签只有英雄。先解码足以覆盖紧凑行高首屏的条目，其他图保持压缩状态。
      const first = Math.min(36, Math.ceil(innerHeight / 34));
      const concurrency = staged && manifest ? 24 : 6;
      batch = new PortraitBatch(keys, first, portraitReader(source, preparation), concurrency);
      if (mayWait) await waitForPortraits(batch, source, signal, update);
    }
    signal.throwIfAborted();
    update({ stage: 'commit', source, batch: mayWait ? batch : undefined, canCancel: false });
    if (mayWait) await painted();
    signal.throwIfAborted();
    if (storage) await storage.save(signal);
    signal.throwIfAborted();
    if (staged) {
      const opened = await commit();
      // 同一修订的名单按实际对象身份核对，允许传输层改变字段顺序。
      if (
        source.source_stamp !== opened.source_stamp ||
        source.locale !== opened.locale ||
        source.metadata_locale !== opened.metadata_locale ||
        source.name_stamp !== opened.name_stamp ||
        source.entries.length !== opened.entries.length ||
        source.entries.some(({ group, id, number }, index) => {
          const entry = opened.entries[index];
          return group !== entry.group || id !== entry.id || number !== entry.number;
        })
      )
        throw new Error(
          t('准备期间来源已变化，请重新检测。', 'The source changed during preparation. Check it again.'),
        );
      source = { ...opened, entries: source.entries };
    }
    if (manifest) source = withManifest(source, manifest);
    if (batch) remaining = batch.adopt(source, portraitReader(source));
    await attach(source);
    attached = true;
    return source;
  } finally {
    if (!attached) batch?.dispose(signal.aborted ? 'user' : 'source');
    if (preparation) {
      const handle = { preparation };
      const discard = async () => {
        if (attached && remaining) await remaining;
        if (!lifetime.aborted) await backend.discardPreparation!(handle, context());
      };
      // 候选释放与活动目录相互独立。清理失败不能把已经提交的切换误报为失败。
      void discard().catch(() => {});
    }
  }
}
