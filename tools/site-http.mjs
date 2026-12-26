import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { buildPath } from './site-state.mjs';

// Workers 会把作用域包名中的 @ 重定向到 %40。只编码请求路径，保留清单和落盘文件名。
export function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function siteReader(origin) {
  const get = (path) =>
    fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store' });
  async function current() {
    const r = await get('versions.json');
    if (r.status === 404) return null;
    assert(r.ok, '无法读取站点版本 ' + r.status);
    const version = await r.json();
    assert(/^[0-9a-f]{24}$/.test(version.id));
    return version;
  }
  async function read(path, info, verify = false) {
    // Workers 会将目录首页规范化为带斜杠的地址，其他资源不跟随跳转。
    const r = await get(encodePath(path).replace(/\/index\.html$/, '/'));
    assert(r.ok, path + ' ' + r.status);
    if (verify) assert.match(r.headers.get('cache-control') ?? '', /\bimmutable\b/i);
    if (path.endsWith('.wasm')) assert.match(r.headers.get('content-type') ?? '', /^application\/wasm\b/);
    const bytes = Buffer.from(await r.arrayBuffer());
    assert(bytes.length === info.size && hash('sha256', bytes) === info.sha256, path);
    return bytes;
  }

  async function check(next, index) {
    const root = await get('versions.json');
    assert.equal(root.status, 200);
    assert.match(root.headers.get('cache-control') ?? '', /\bno-store\b/i);
    assert.deepEqual(await root.json(), next);
    const page = await get('');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('cache-control') ?? '', /\bno-store\b/i);
    assert.equal(await page.text(), index);
    for (const item of next.files.filter((f) =>
      /(\.wasm|worker[^/]*\.js|\/backend\.js|\/workbench\.js|\/index\.html|start\.js|\.json)$/.test(f.path),
    ))
      await read(buildPath(next, item.path), item, true);
  }
  async function prepare(next, prior, retain) {
    const changed = prior?.id !== next.id;
    if (changed && prior) {
      if (prior.web === next.web)
        assert.equal(prior.workbench.manifest, next.workbench.manifest, '同版工作台清单已变更');
      if (prior.backend === next.backend)
        assert.equal(prior.wasm.manifest, next.wasm.manifest, '同版后端清单已变更');
      // 换包时保留上一版的延迟模块。
      if (prior.build !== next.build) {
        assert(prior.files.length <= 2048);
        for (const item of prior.files) {
          const path = buildPath(prior, item.path);
          const bytes = await read(path, item);
          retain(path, bytes);
        }
      }
    }

    return changed;
  }
  return { get, current, check, prepare };
}
