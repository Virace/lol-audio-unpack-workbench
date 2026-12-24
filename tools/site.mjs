import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { versionTablePath } from '../src/shared/manifests.ts';
import { buildId, buildPath, checkTable, siteId } from './site-state.mjs';
import { ui, wasm, local, select, compatible, sha } from './site-releases.mjs';
import { workbench, webBackend } from './site-assets.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { 'out-dir': { type: 'string' }, serve: { type: 'boolean' }, port: { type: 'string' } },
});
const [mode, webInput, backendInput] = positionals;
const online = mode === 'github';
assert(
  positionals.length <= 3 && (online || (mode === 'local' && webInput && backendInput)),
  '需要 github 或 local <工作台清单> <Web 清单>',
);
assert(!online || !Object.keys(values).length, '自定义输出和预览仅限本地');
assert(!values.port || values.serve, '--port 仅配合 --serve 使用');

const table = readFileSync('site' + versionTablePath);
const gameVersions = checkTable(table);
const [front, back] = online
  ? select(webInput, backendInput, process.env.SITE_CHANNEL === 'preview')
  : [local(ui, webInput), local(wasm, backendInput)];
const a = front.manifest,
  b = back.manifest;
assert(compatible(a, b), '站点需要 API 1.2 或兼容次版本、资源格式 1 和兼容的工作台');
const assets = new Map();
for (const [path, data] of workbench(front)) assets.set('workbench/' + path, data);
const backend = webBackend(back);
for (const [path, data] of backend.files) assets.set('backend/' + path, data);
assets.set(b.resources.name, backend.data);
assets.set('dependencies.json', Buffer.from(JSON.stringify(b.dependencies ?? {})));
assets.set('start.js', readFileSync('site/start.js'));

// 仅替换游戏表也生成新组合。模块按实际文件复用缓存，不因版本列表更新而再次下载。
const files = [...assets].map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha(bytes) }));
const build = buildId(files);
// 只低优先级预取同一版本目录的 Worker 脚本。没有用户操作时不打开会话，也不请求游戏音频。
const hints = files
  .filter(({ path }) => /^backend\/.*worker[^/]*\.js$/i.test(path))
  .map(({ path }) => '<link rel="prefetch" as="script" href="./builds/' + build + '/' + path + '">')
  .join('\n  ');
const page = readFileSync('site/index.html', 'utf8')
  .replaceAll('BUILD_ID', build)
  .replace('<!-- WORKER_HINTS -->', hints);
const headers = readFileSync('site/_headers');
const inputs = {
  build,
  web: a.web,
  backend: b.backend,
  api: b.api,
  resources: b.resources,
  workbench: { commit: a.commit, manifest: front.digest, zip: a.contract.sha256, static: a.static.sha256 },
  wasm: {
    commit: b.commit,
    manifest: back.digest,
    zip: b.bundle.sha256,
    dependencies: b.dependencies,
    pairs: backend.pairs,
  },
  host: online ? process.env.GITHUB_SHA : null,
  gameVersions,
  files,
};
const id = siteId(inputs, page, headers);
const version = { id, ...inputs };
const target = online ? 'site-dist' : join(values['out-dir'] ?? 'release', 'site-' + id);
function write(path, bytes) {
  const file = join(target, path);
  mkdirSync(dirname(file), { recursive: true });
  if (!online && existsSync(file))
    assert(readFileSync(file).equals(Buffer.from(bytes)), '已有组合内容不符，保留原文件 ' + file);
  else writeFileSync(file, bytes, { flag: 'wx' });
}
for (const [name, bytes] of assets) write(buildPath(version, name), bytes);
write('index.html', page);
write('_headers', headers);
write(versionTablePath.slice(1), table);
write('versions.json', JSON.stringify(version, null, 2) + '\n');
console.log(target, id, 'Workbench', a.web, 'WASM', b.backend, '资源', b.resources.revision);
if (online && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'id=' + id + '\n');
if (values.serve) {
  const { serve } = await import('./site-preview.mjs');
  await serve(target, values.port);
}
