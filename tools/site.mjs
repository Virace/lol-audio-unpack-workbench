import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { ui, wasm, local, select, compatible, sha } from './site-releases.mjs';

const [mode, webInput, backendInput] = process.argv.slice(2);
const online = mode === 'github';
assert(online || (mode === 'local' && webInput && backendInput), '需要 github 或 local <工作台清单> <Web 清单>');
const [front, back] = online
  ? select(webInput, backendInput, process.env.SITE_CHANNEL === 'preview')
  : [local(ui, webInput), local(wasm, backendInput)];
const a = front.manifest,
  b = back.manifest;
assert(compatible(a, b), '版本不兼容');
const assets = new Map();
const limit = 64 * 1024 * 1024;
function checkFile(data, meta) {
  assert(
    data && data.length > 0 && data.length === meta.size && sha(data) === meta.sha256,
    '文件大小或摘要不符 ' + (meta.path ?? meta.name),
  );
}
function unpack(release, meta, name, folder) {
  assert.equal(meta.name, name);
  const bytes = release.read(name);
  checkFile(bytes, meta);
  const seen = new Set();
  let total = 0;
  // 不信任 ZIP 内的路径。先限量、拒绝重复项，再按清单逐项验证，最终只写站点需要的文件。
  const files = unzipSync(bytes, {
    filter: (entry) => {
      const key = entry.name.toLowerCase();
      assert(
        entry.name
          .split('/')
          .every((part) => /^[a-zA-Z0-9@+_-][a-zA-Z0-9@+_.-]*$/.test(part) && !part.endsWith('.')),
      );
      assert(!seen.has(key) && seen.size < 2048 && (total += entry.originalSize) <= limit);
      seen.add(key);
      return true;
    },
  });
  assert.equal(seen.size, meta.files.length);
  for (const item of meta.files) {
    assert(seen.delete(item.path.toLowerCase()) && Object.hasOwn(files, item.path), item.path);
    checkFile(files[item.path], item);
    if (item.path.startsWith('dist/') || item.path.startsWith('licenses/'))
      assets.set(folder + '/' + item.path, files[item.path]);
  }
}
unpack(front, a.contract, 'lol-audio-unpack-workbench-' + a.web + '-contract.zip', 'workbench');
unpack(back, b.bundle, 'lol-audio-unpack-web-' + b.backend + '-backend.zip', 'backend');
assert(
  assets.has('backend/' + b.module) &&
    assets.has('backend/dist/NOTICE.txt') &&
    assets.has('workbench/' + a.module) &&
    assets.has('workbench/' + a.license),
);
assert(Buffer.from(assets.get('workbench/' + a.entry)).includes('data-web="' + a.web + '"'));
const data = back.read(b.resources.name);
checkFile(data, b.resources);
const resources = JSON.parse(data);
assert.equal(resources.format, b.resources.format);
assert.equal(resources.revision, b.resources.revision);
assert(/^[a-f0-9]{64}$/.test(resources.revision));
assets.set(b.resources.name, data);
// 同一构建目录内保留后端依赖，旧页面展开关于时不会读到下一版的站点清单。
assets.set('dependencies.json', Buffer.from(JSON.stringify(b.dependencies ?? {})));
assets.set('start.js', readFileSync('site/start.js'));
const template = readFileSync('site/index.html', 'utf8');
const headers = readFileSync('site/_headers');
const id = sha(
  [front.digest, back.digest, sha(assets.get('start.js')), sha(template), sha(headers)].join('/'),
).slice(0, 24);
const version = {
  id,
  web: a.web,
  backend: b.backend,
  api: b.api,
  resources: b.resources,
  workbench: { commit: a.commit, manifest: front.digest, zip: a.contract.sha256 },
  wasm: { commit: b.commit, manifest: back.digest, zip: b.bundle.sha256, dependencies: b.dependencies },
  host: process.env.GITHUB_SHA ?? null,
  files: [...assets].map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha(bytes) })),
};
const target = online ? 'site-dist' : 'release/site-' + id;
function write(path, bytes) {
  const file = join(target, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}
for (const [name, bytes] of assets) write('builds/' + id + '/' + name, bytes);
write('index.html', template.replaceAll('BUILD_ID', id));
write('_headers', headers);
write('versions.json', JSON.stringify(version, null, 2) + '\n');
console.log(target, id, 'Workbench', a.web, 'WASM', b.backend, '资源', b.resources.revision);
if (online && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'id=' + id + '\n');
