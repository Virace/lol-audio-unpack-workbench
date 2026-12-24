import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkSite } from './site-state.mjs';
import { siteReader } from './site-http.mjs';
import { versionTablePath } from '../src/shared/manifests.ts';

const [task] = process.argv.slice(2);
const origin = 'https://lauw.oogoo.top/';
const { get, current, check, prepare } = siteReader(origin);
function candidate() {
  const read = (file) => readFileSync('site-dist/' + file);
  const version = JSON.parse(read('versions.json'));
  assert(
    version.gameVersions === undefined && !existsSync('site-dist' + versionTablePath),
    '部署目录包含本地预览表',
  );
  checkSite(version, read);
  return version;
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
  const next = candidate();
  const prior = await current();
  const changed = await prepare(next, prior, (path, bytes) => {
    mkdirSync(dirname('site-dist/' + path), { recursive: true });
    writeFileSync('site-dist/' + path, bytes, { flag: 'wx' });
  });
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
  console.log(changed ? '已准备切换到 ' + next.id : '当前组合已上线，跳过部署');
} else if (task === 'check') {
  const next = candidate();
  for (let attempt = 0; ; attempt++) {
    try {
      await check(next, readFileSync('site-dist/index.html', 'utf8'));
      console.log('已核对站点组合、缓存、入口、业务资源、Worker 与 WASM', next.id);
      break;
    } catch (error) {
      if (attempt >= 5) throw error;
      await delay(5000);
    }
  }
} else throw new Error('未知站点操作');
