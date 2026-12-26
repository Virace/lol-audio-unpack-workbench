import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { actions } from './site-actions.mjs';
import { cloudflare, target } from './site-cloudflare.mjs';
import { checkDeployment, openSite, prepare, promotion } from './site-history.mjs';
import { siteReader } from './site-http.mjs';
import { ui } from './site-releases.mjs';

async function retry(check) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      if (attempt >= 5) throw error;
      await delay(5000);
    }
  }
}

export async function deploy({ worker, reader, active, prior, plan, confirm, verify = retry }) {
  const { candidate, changed } = plan;
  const { id, sha256 } = candidate.entry;
  if (!changed) {
    await confirm();
    await checkDeployment(reader, plan);
    console.log('当前组合已上线，跳过上传', id);
    return;
  }
  console.log('准备切换', prior?.id, '→', id, sha256, '原 Worker 版本', active.version);
  const version = worker.upload(id);
  // 上传版本不分配流量。慢操作结束后，在环境锁内再核对目标和现有部署。
  assert.deepEqual(await worker.current(), active, 'Worker 部署已变化');
  assert.deepEqual(await reader.current(), prior, '站点已切换');
  await confirm();
  try {
    await worker.activate(version, id);
    await verify(async () => {
      assert.equal((await worker.current()).version, version);
      await checkDeployment(reader, plan);
    });
  } catch (error) {
    // 仅撤回这次失败的切换。若另有部署接管，禁止覆盖。
    const live = await worker.current();
    if (live.version === version) {
      await worker.activate(active.version, 'restore ' + active.version);
      await verify(async () => {
        assert.equal((await worker.current()).version, active.version);
        assert.deepEqual(await reader.current(), prior);
      });
      console.error('上线核对失败，已恢复原 Worker 版本', active.version);
    }
    throw error;
  }
  console.log('已核对站点、缓存、全部组件和归档', id, version);
}

function write(file, bytes) {
  const dest = join('site-dist', file);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, bytes, { flag: 'wx' });
}

async function main() {
  const [mode] = process.argv.slice(2);
  const {
    GITHUB_SHA,
    GITHUB_REF,
    GITHUB_REPOSITORY,
    GITHUB_WORKFLOW_REF,
    GITHUB_EVENT_NAME,
    GITHUB_EVENT_PATH,
    GITHUB_RUN_ATTEMPT,
    PREVIEW_ORIGIN,
  } = process.env;
  assert(GITHUB_REPOSITORY === ui && GITHUB_REF === 'refs/heads/main', '仅限工作台 main');
  assert(['preview', 'verify-preview', 'verify', 'promote', 'restore'].includes(mode), '不支持的站点操作');
  const preview = mode === 'preview';
  const workflow = preview ? 'site-preview.yml' : 'deploy-site.yml';
  assert.equal(GITHUB_WORKFLOW_REF, ui + '/.github/workflows/' + workflow + '@refs/heads/main');
  const event = JSON.parse(readFileSync(GITHUB_EVENT_PATH));
  if (!preview) {
    assert(GITHUB_EVENT_NAME === 'workflow_dispatch' && event.inputs.mode === mode, '仅接受指定的手动操作');
    if (['promote', 'restore'].includes(mode))
      assert(event.sender.type === 'User' && GITHUB_RUN_ATTEMPT === '1', '主站切换请由维护者重新指定');
  }
  const environment = preview || mode === 'verify-preview' ? 'preview' : 'production';
  const endpoint = target(environment, PREVIEW_ORIGIN);
  const worker = cloudflare(endpoint);
  const reader = siteReader(endpoint.origin);
  const active = await worker.current();
  assert((await reader.get('')).ok, '域名不可访问');
  const prior = await reader.current();
  console.log('已读取', endpoint.name, endpoint.origin, active, prior?.id);
  if (mode === 'verify' || mode === 'verify-preview') return;
  const github = actions();
  let candidate;
  let confirm = async () => {};
  if (preview) {
    const bytes = readFileSync('lauw-site.zip');
    const { pair, sha256 } = JSON.parse(readFileSync('pair.json'));
    candidate = openSite(bytes, sha256);
    assert(
      candidate.version.schema === 2 && candidate.version.host === GITHUB_SHA && pair.front.sha === GITHUB_SHA,
    );
    assert.equal(candidate.version.wasm.commit, pair.back.sha);
    confirm = () => github.confirm(pair);
  } else {
    candidate = promotion(event.inputs, prior, github);
  }
  const restore = mode === 'restore' && event.inputs.site_sha256;
  mkdirSync('site-dist');
  const plan = await prepare({ reader, prior, environment, github, candidate, restore }, write);
  await deploy({ worker, reader, active, prior, plan, confirm });
}

if (import.meta.main) await main();
