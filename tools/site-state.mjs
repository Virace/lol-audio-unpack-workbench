import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { parseVersionTable, versionTablePath } from '../src/shared/manifests.ts';

const sha = (bytes) => hash('sha256', bytes);

export function buildId(files) {
  return sha(JSON.stringify(files)).slice(0, 24);
}

export function siteId(version, index, headers) {
  // host 标记装配时所用的提交，单独重跑不改变相同成品的身份。
  const { build, web, backend, api, resources, workbench, wasm, gameVersions } = version;
  return sha(
    JSON.stringify({
      build,
      web,
      backend,
      api,
      resources,
      workbench,
      wasm,
      gameVersions,
      index: sha(index),
      headers: sha(headers),
    }),
  ).slice(0, 24);
}

export function checkTable(table) {
  const { live } = parseVersionTable(table);
  assert(live.length >= 2, '首发站点至少要有两个不同的正式服版本');
  return { path: versionTablePath, size: table.length, sha256: sha(table) };
}

export function checkSite(version, read) {
  const { build, files, gameVersions } = version;
  assert(files.length > 0 && files.length <= 2048);
  assert.equal(buildId(files), build);
  assert.deepEqual(checkTable(read(versionTablePath.slice(1))), gameVersions);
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
  // 早期站点用组合 ID 作为资源目录。保留上一版时还要能读回旧路径。
  const key = version.build ?? version.id;
  assert(/^[a-f0-9]{24}$/.test(key));
  assert(path.split('/').every((part) => /^[a-zA-Z0-9@+_-][a-zA-Z0-9@+_.-]*$/.test(part)));
  return 'builds/' + key + '/' + path;
}
