import assert from 'node:assert/strict';
import { hash, randomUUID } from 'node:crypto';
import { buildPath } from './site-state.mjs';

// Workers 会把作用域包名中的 @ 重定向到 %40。只编码请求路径，保留清单和落盘文件名。
export function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function siteReader(origin, request = fetch) {
  async function get(path, probe = false) {
    const url = origin + path;
    const r = await request(url, { redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (!r.ok && !probe) console.error(await describe(url, r));
    return r;
  }
  async function describe(url, r) {
    const headers = ['date', 'cf-ray', 'cf-cache-status', 'age', 'cache-control', 'etag', 'x-lau-version'];
    const utc = new Date().toISOString();
    const bytes = await r.clone().arrayBuffer();
    return JSON.stringify({
      utc,
      url,
      status: r.status,
      size: bytes.byteLength,
      sha256: hash('sha256', new Uint8Array(bytes)),
      ...Object.fromEntries(headers.map((key) => [key, r.headers.get(key)])),
    });
  }
  async function missing(build, version, previous) {
    // 首次迁移可能命中仍会长期缓存 404 的旧配置。每轮使用独立探针，先确认响应版本。
    const path = 'builds/' + build + '/missing-' + randomUUID() + '.js';
    const r = await get(path, true);
    const info = await describe(origin + path, r);
    console.log('缺件探测', info);
    assert.equal(r.status, 404);
    const actual = r.headers.get('x-lau-version');
    if (previous && (!actual || actual === previous)) return false;
    assert.equal(actual, version);
    assert.match(r.headers.get('cache-control') ?? '', /^no-store$/i);
    return true;
  }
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
    await checkAssets(next);
  }

  async function checkAssets(next) {
    const queue = next.files.values();
    // 首错后停止派发，等本轮在途请求结束再重试或撤回。
    let failure;
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        try {
          while (!failure) {
            const { value, done } = queue.next();
            if (done) break;
            await read(buildPath(next, value.path), value, true);
          }
        } catch (error) {
          failure ??= error;
        }
      }),
    );
    if (failure) throw failure;
  }
  return { get, current, check, read, checkAssets, missing };
}
