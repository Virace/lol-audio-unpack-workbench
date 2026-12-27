import assert from 'node:assert/strict';
import { hash } from 'node:crypto';

const sha = (bytes) => hash('sha256', bytes);

export function buildId(files) {
  return sha(JSON.stringify(files)).slice(0, 24);
}

export function siteId(version, index, headers) {
  // 旧站点没有把宿主提交计入组合 ID。保留原算法以核验迁移和整组恢复的旧成品。
  const { build, web, backend, api, resources, workbench, wasm } = version;
  assert(version.schema === undefined || version.schema === 2, '不支持的站点清单');
  // 新入口回填自身的组合 ID。校验时只还原该字段，旧成品仍按原始字节计算。
  if (version.id && index.includes('data-site="')) {
    const marker = 'data-site="' + version.id + '"';
    assert(index.includes(marker), '入口标注的站点组合不符');
    index = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
      .decode(index)
      .replace(marker, 'data-site="SITE_ID"');
  }
  return sha(
    JSON.stringify({
      ...(version.schema === 2 ? { schema: 2, host: version.host } : {}),
      build,
      web,
      backend,
      api,
      resources,
      workbench,
      wasm,
      index: sha(index),
      headers: sha(headers),
    }),
  ).slice(0, 24);
}

export function checkSite(version, read) {
  const { build, files } = version;
  assert(files.length > 0 && files.length <= 2048);
  assert.equal(buildId(files), build);
  assert.equal(siteId(version, read('index.html'), read('_headers')), version.id, '站点根文件与组合不符');
  const assets = new Map();
  for (const item of files) {
    const path = buildPath(version, item.path);
    const data = read(path);
    assert(!assets.has(path) && data.length === item.size && sha(data) === item.sha256, path);
    assets.set(path, data);
  }
  return assets;
}

export function buildPath(version, path) {
  assert(/^[a-f0-9]{24}$/.test(version.build));
  assert(path.split('/').every((part) => /^[a-zA-Z0-9@+_-][a-zA-Z0-9@+_.-]*$/.test(part)));
  return 'builds/' + version.build + '/' + path;
}
