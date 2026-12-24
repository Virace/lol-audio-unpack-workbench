import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, posix } from 'node:path';
import { unzipSync } from 'fflate';
import { previewVersionsMeta, validCatalog } from '../src/shared/manifests.ts';
import { sha } from './site-releases.mjs';

const limit = 64 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });

export function checkFile(data, meta) {
  assert(
    data && data.length > 0 && data.length === meta.size && sha(data) === meta.sha256,
    '文件大小或摘要不符 ' + (meta.path ?? meta.name),
  );
}

function unpack(release, meta, name) {
  assert.equal(meta.name, name);
  const bytes = release.read(name);
  checkFile(bytes, meta);
  const seen = new Set();
  let total = 0;
  // 先限量、拒绝重复项，再逐项核对 ZIP，不把接入资料写入站点。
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
  const result = new Map();
  for (const item of meta.files) {
    assert(seen.delete(item.path.toLowerCase()) && Object.hasOwn(files, item.path), item.path);
    checkFile(files[item.path], item);
    if (item.path.startsWith('dist/') || item.path.startsWith('licenses/'))
      result.set(item.path, files[item.path]);
  }
  return result;
}

export function workbench(front) {
  const a = front.manifest;
  const prefix = 'lol-audio-unpack-workbench-' + a.web;
  const kit = unpack(front, a.contract, prefix + '-contract.zip');
  const pages = unpack(front, a.static, prefix + '-static.zip');
  // 公开类型只随接入包交付，静态包和站点都不需要它。
  assert(a.types === 'dist/workbench.d.ts' && kit.delete(a.types), '接入包缺少挂载声明');
  assert.equal(kit.size, pages.size, '接入包与静态包文件数不符');
  for (const [path, bytes] of pages)
    assert(kit.has(path) && Buffer.from(bytes).equals(kit.get(path)), '接入包与静态包不一致 ' + path);
  assert(kit.has(a.module) && kit.has(a.license));
  const page = utf8.decode(kit.get(a.entry));
  assert(page.includes('data-web="' + a.web + '"'));
  for (const [, url] of page.matchAll(/\s(?:src|href)=["']([^"']+)["']/g))
    assert(kit.has('dist/' + url.replace(/^\.\//, '')), '工作台入口资源缺失 ' + url);
  // 旧包会无条件请求静态表，不能仅凭 API 版本判断是否支持按需启用。
  assert(
    [...kit].some(([path, bytes]) => path.endsWith('.js') && Buffer.from(bytes).includes(previewVersionsMeta)),
    '工作台不支持将静态选版表限定在本地预览',
  );
  return kit;
}

function backendModules(files) {
  const modules = {};
  let workers = 0;
  let wasm = 0;
  for (const [path, bytes] of files) {
    if (path.endsWith('.wasm')) {
      assert(WebAssembly.validate(bytes), '无效 WASM ' + path);
      wasm++;
    }
    if (!path.endsWith('.js')) continue;
    const code = utf8.decode(bytes);
    modules['/' + path] = code;
    // 摘要正确但漏打包的延迟模块直到解码时才会报错。按入口和各分块的相对路径核对。
    for (const [, asset] of code.matchAll(
      /(?:new URL\(\s*|\bfrom\s*|import\(\s*)["'`]((?:\.\/)?(?:assets\/)?[\w.-]+\.(?:js|wasm))["'`]/g,
    )) {
      const target = posix.join(posix.dirname(path), asset);
      assert(files.has(target), 'Web 附件缺少 ' + target);
      if (asset.includes('worker') && asset.endsWith('.js')) workers++;
    }
  }
  assert(workers && wasm, 'Web 包缺少 Worker 或 WASM');
  return modules;
}

export function webBackend(back) {
  const b = back.manifest;
  const files = unpack(back, b.bundle, 'lol-audio-unpack-web-' + b.backend + '-backend.zip');
  assert(files.has(b.module) && files.has('dist/NOTICE.txt'));
  const data = back.read(b.resources.name);
  checkFile(data, b.resources);
  const resources = JSON.parse(utf8.decode(data));
  const { revision, ...contents } = resources;
  assert.equal(resources.format, b.resources.format);
  assert.equal(revision, b.resources.revision);
  assert.equal(sha(JSON.stringify(contents)), revision, '资源内容与修订不符');

  const modules = backendModules(files);
  const probe = spawnSync(
    process.execPath,
    ['--permission', '--no-addons', join(import.meta.dirname, 'site-probe.mjs')],
    {
      env: {},
      input: JSON.stringify({ modules, resources }),
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    },
  );
  if (probe.error) throw probe.error;
  assert.equal(probe.status, 0, 'Web 附件握手失败 ' + probe.stderr.slice(0, 500));
  const info = JSON.parse(probe.stdout);
  assert.equal(info.backend.version, b.backend);
  assert.equal(info.api.major, b.api.major);
  assert.equal(info.api.minor, b.api.minor);
  assert.equal(info.resources.format, resources.format);
  assert.equal(info.resources.revision, revision);
  const cdn = info.capabilities.riotCdn;
  assert(
    validCatalog(cdn, info.api.minor) && Array.isArray(cdn.pairs),
    '站点要求声明有效的 riotCdn.pairs，允许空数组',
  );
  return { files, data, pairs: cdn.pairs.length };
}
