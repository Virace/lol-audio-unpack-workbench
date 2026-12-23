import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const [task] = process.argv.slice(2);
const origin = 'https://lauw.oogoo.top/';
const get = (path) =>
  fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store' });
async function current() {
  const r = await get('versions.json');
  if (r.status === 404) return null;
  assert(r.ok, '无法读取线上版本 ' + r.status);
  const version = await r.json();
  assert(/^[0-9a-f]{24}$/.test(version.id));
  return version;
}
async function read(path, info) {
  // Workers 会将目录首页规范化为带斜杠的地址，其他资源不跟随跳转。
  const r = await get(path.replace(/\/index\.html$/, '/'));
  assert(r.ok, path + ' ' + r.status);
  if (path.endsWith('.wasm')) assert.match(r.headers.get('content-type') ?? '', /^application\/wasm\b/);
  const bytes = Buffer.from(await r.arrayBuffer());
  assert(bytes.length === info.size && hash('sha256', bytes) === info.sha256, path);
  return bytes;
}

if (task === 'verify') {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
  assert(token && /^[a-f0-9]{32}$/.test(account), '请检查 production 的 Cloudflare 凭据');
  const response = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/lauw/deployments',
    {
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    },
  );
  assert(response.ok, '读取 lauw 部署记录失败 HTTP ' + response.status);
  const result = await response.json();
  assert(result.success && result.result.deployments.length > 0, '没有找到 lauw 的部署记录');
  assert((await get('')).ok, '域名不可访问');
  console.log('Cloudflare 只读验证通过，已读取 lauw 部署记录并访问 ' + origin);
} else if (task === 'prepare') {
  const prior = await current();
  const next = JSON.parse(readFileSync('site-dist/versions.json'));
  const changed = prior?.id !== next.id;
  if (changed && prior) {
    if (prior.web === next.web)
      assert.equal(prior.workbench.manifest, next.workbench.manifest, '同版工作台清单已变更');
    if (prior.backend === next.backend)
      assert.equal(prior.wasm.manifest, next.wasm.manifest, '同版后端清单已变更');
    // 保留上一版的延迟加载模块，避免已打开的页面在切版后无法启动解码 Worker。
    assert(prior.files.length <= 2048);
    for (const item of prior.files) {
      assert(item.path.split('/').every((part) => /^[a-zA-Z0-9@+_-][a-zA-Z0-9@+_.-]*$/.test(part)));
      const path = 'builds/' + prior.id + '/' + item.path;
      const bytes = await read(path, item);
      mkdirSync(dirname('site-dist/' + path), { recursive: true });
      writeFileSync('site-dist/' + path, bytes, { flag: 'wx' });
    }
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
  console.log(changed ? '已准备切换到 ' + next.id : '当前组合已上线，跳过部署');
} else if (task === 'check') {
  const next = JSON.parse(readFileSync('site-dist/versions.json'));
  for (let attempt = 0; ; attempt++) {
    try {
      const live = await current();
      assert.equal(live?.id, next.id);
      assert((await (await get('')).text()).includes('/' + next.id + '/start.js'));
      for (const item of next.files.filter((f) =>
        /(\.wasm|\/backend\.js|\/workbench\.js|\/index\.html|start\.js|\.json)$/.test(f.path),
      ))
        await read('builds/' + next.id + '/' + item.path, item);
      console.log('线上版本、入口、业务资源与 WASM 校验通过', next.id);
      break;
    } catch (error) {
      if (attempt >= 5) throw error;
      await delay(5000);
    }
  }
} else throw new Error('未知站点操作');
