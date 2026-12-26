import assert from 'node:assert/strict';
import { hash } from 'node:crypto';

const sha = (bytes) => hash('sha256', bytes);

export function buildId(files) {
  return sha(JSON.stringify(files)).slice(0, 24);
}

export function siteId(version, index, headers) {
  // host 标记装配时所用的提交，单独重跑不改变相同成品的身份。
  const { build, web, backend, api, resources, workbench, wasm } = version;
  return sha(
    JSON.stringify({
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
