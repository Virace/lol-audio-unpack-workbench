import type { Backend, CallContext, Extensions, ExtensionName, Operations } from '../../contract/v1';
import { t } from '../shared/i18n';
import { post } from './transport';
import { extensions, methodName } from './bindings';
import { httpPreview } from './http-preview';

function operation<K extends ExtensionName>(key: K) {
  return (input: Operations<Blob>[K]['input'], context: CallContext) => post(key, input, context);
}

// 本机旧操作仍保留原来的字段与返回值。只有适配器可以把路径用作打开来源的引用。
export function localBackend(): Backend<Blob> {
  const methods: Extensions<Blob> = Object.fromEntries(extensions.map((key) => [methodName(key), operation(key)]));
  return {
    describe: (context) => post('describe', {}, context),
    resources: (input, context) => post('resources', input, context),
    manifestVersions: (context) => post('manifest-versions', {}, context),
    inspectManifest(input, ctx) {
      if ('manifest_id' in input) return post('inspect-manifest', input, ctx);
      const form = new FormData();
      if ('game' in input) {
        const { game, lcu, bundle_url } = input;
        if ('manifest_id' in game && 'manifest_id' in lcu)
          return post('inspect-manifest', { game, lcu, bundle_url }, ctx);
        for (const role of ['game', 'lcu'] as const) {
          const part = input[role];
          if ('file' in part) form.append(role + '_file', new Blob([part.file]), role + '.manifest');
          else form.append(role + '_manifest_id', part.manifest_id);
        }
      } else {
        form.append('file', new Blob([input.file]), 'game.manifest');
      }
      if (input.bundle_url) form.append('bundle_url', input.bundle_url);
      return post('inspect-manifest', form, ctx);
    },
    async open({ source_ref, locale, kind }, ctx) {
      if (kind === 'cdn') return post('open-manifest', { source_ref, locale }, ctx);
      const { scope, ...opened } = await post('open', { path: source_ref, locale }, ctx);
      return { ...opened, source_ref: scope.client };
    },
    details: (input, context) => post('details', input, context),
    async media(input, ctx) {
      const result = await post('media', input, ctx);
      if (result.tracks) return result;
      if (!input.known_stamp || result.stamp !== input.known_stamp)
        throw new Error(t('来源已变化，请刷新目录。', 'The source changed. Refresh the listing.'));
      return { unchanged: true, stamp: result.stamp };
    },
    openPreview: httpPreview,
    async deliver(input, ctx) {
      if (input.target !== 'task') throw new Error(t('请通过本机任务导出。', 'Export using a local task.'));
      return { status: 'accepted', task: await post('start', input.task, ctx) };
    },
    extensions: methods,
    close() {},
  };
}
