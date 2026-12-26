import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// 在不继承令牌的独立进程内握手。只链接已逐项校验的附件，整个过程不需要目录、网络或 Worker。
const { modules, resources } = JSON.parse(readFileSync(0, 'utf8'));
const root = 'https://site.invalid/';
registerHooks({
  resolve(specifier, context) {
    const url = new URL(specifier, context.parentURL ?? root);
    assert(url.href === root + url.pathname.slice(1) && Object.hasOwn(modules, url.pathname));
    return { url: url.href, shortCircuit: true };
  },
  load(url) {
    return { format: 'module', source: modules[new URL(url).pathname], shortCircuit: true };
  },
});
globalThis.fetch = () => {
  throw new Error('握手不应发起网络请求');
};
const { createBackend } = await import(root + 'dist/backend.js');
const backend = createBackend(resources);
const ctx = () => ({ language: 'en', request_id: crypto.randomUUID(), signal: AbortSignal.timeout(5000) });
try {
  const info = await backend.describe(ctx());
  const actions = [
    'chooseSource',
    'inspectManifest',
    'open',
    'details',
    'media',
    'openPreview',
    'deliver',
    'close',
  ];
  const { sources, targets, delivery, features } = info.capabilities;
  const includes = (list, value) => Array.isArray(list) && list.includes(value);
  assert(includes(sources, 'game') && includes(targets, 'champion'), '缺少游戏或英雄来源');
  assert(includes(delivery?.targets, 'download') && includes(delivery?.formats, 'wem'), '缺少浏览器下载能力');
  if (info.capabilities.riotCdn?.versions) actions.push('manifestVersions');
  if (delivery.zip) {
    assert(includes(features, 'exportPreview'), 'ZIP 交付未声明导出预览');
    actions.push('previewDelivery');
  }
  for (const key of actions) assert.equal(typeof backend[key], 'function', '缺少后端操作 ' + key);
  const data = await backend.resources({ revision: resources.revision }, ctx());
  assert.deepEqual(data, resources, '后端返回了不同的业务资源');
  process.stdout.write(JSON.stringify(info));
} finally {
  backend.close();
}
