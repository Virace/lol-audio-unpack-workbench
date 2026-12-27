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
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      console.error(new Date().toISOString(), '核验失败，第', attempt, '轮', error.message.slice(0, 300));
      if (attempt >= 6) throw error;
      await delay(5000);
    }
  }
}

// 本次实测两种入口并存数十秒。给准备版留出传播时间，之后重新实读，单点不能证明全球就绪。
const settle = () => delay(60_000);

export async function deploy({
  worker,
  reader,
  active,
  prior,
  plan,
  confirm,
  verify = retry,
  wait = settle,
  pause = delay,
}) {
  const { candidate, changed, stage } = plan;
  const { id, sha256, build } = candidate.entry;
  async function guard(expected) {
    await confirm();
    assert.deepEqual(await reader.current(), prior, '站点已切换');
    assert.deepEqual(await worker.current(), expected, 'Worker 部署已变化');
  }
  if (!changed) {
    await guard(active);
    await checkDeployment(reader, plan);
    await reader.missing(build, active.version);
    console.log('当前组合已上线，跳过上传', id);
    return;
  }
  console.log('准备切换', prior?.id, '→', id, sha256, '构建', build, '原 Worker 版本', active.version);
  const prepared = stage && worker.upload('stage-' + id, true);
  const version = worker.upload(id);
  let fallback = active;
  let owned;
  // 探针与根清单可能由不同版本处理。这里只判断传播，实际资源仍由后面的完整核验把关。
  async function converge(next, previous, target, from) {
    let consecutive = 0;
    for (let sample = 0; sample <= 12; sample++) {
      if (sample) await pause(5000);
      const matches = await reader.missing(build, next, previous);
      const root = matches && (await reader.current());
      if (matches && root?.id === target.id) {
        if (++consecutive === 2) return;
      } else {
        if (matches) assert.deepEqual(root, from, '出现非本次交接的清单');
        console.log('等待传播', next, '根清单', matches ? root?.id : '探针尚未更新');
        consecutive = 0;
      }
    }
    throw new Error('Worker 和根清单传播未收敛 ' + next);
  }
  async function activate(next, message, expected) {
    await guard(expected);
    fallback = expected;
    console.log('切换 Worker', message, next);
    owned = { version: next };
    await worker.activate(next, message);
    const live = await worker.current();
    assert.equal(live.version, next, '切流后 Worker 部署已变化');
    owned = live;
    await converge(next, expected.version, next === prepared ? prior : candidate.version, prior);
  }
  async function check(expected, target, extra) {
    return verify(async () => {
      const live = await worker.current();
      assert.equal(live.version, expected);
      if (owned?.deployment) assert.deepEqual(live, owned);
      owned = live;
      await reader.missing(build, expected);
      await checkDeployment(reader, target);
      if (extra && extra.build !== target.candidate.version.build) await reader.checkAssets(extra);
    });
  }
  try {
    if (stage) {
      await activate(prepared, 'stage ' + id, active);
      await check(prepared, stage, candidate.version);
      console.log('旧入口与新旧资源核验通过，等待准备版传播', prepared);
      await wait();
      await check(prepared, stage, candidate.version);
    }
    await activate(version, id, owned ?? active);
    await check(version, plan, prior);
  } catch (error) {
    // 切入口后撤至已验证的准备版，两个入口打开的页面都能继续加载。
    const live = await worker.current();
    if (owned && live.version === owned.version && (!owned.deployment || live.deployment === owned.deployment)) {
      await worker.activate(fallback.version, 'restore ' + fallback.version);
      if (fallback.version === prepared) await converge(prepared, version, prior, candidate.version);
      await verify(async () => {
        assert.equal((await worker.current()).version, fallback.version);
        assert.deepEqual(await reader.current(), prior);
        if (stage && fallback.version === prepared) {
          await checkDeployment(reader, stage);
          await reader.checkAssets(candidate.version);
        }
      });
      console.error('上线核对失败，已恢复原入口', fallback.version);
    }
    throw error;
  }
  console.log('已核对站点、缓存、全部组件和归档', id, version);
}

function write(file, bytes, phase) {
  const dest = join(phase === 'stage' ? 'site-stage' : 'site-dist', file);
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
  mkdirSync('site-stage');
  const plan = await prepare({ reader, prior, environment, github, candidate, restore }, write);
  await deploy({ worker, reader, active, prior, plan, confirm });
}

if (import.meta.main) await main();
