import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { beforeEach } from 'node:test';
import { deploy } from '../tools/site-deploy.mjs';
import { openSite, prepare } from '../tools/site-history.mjs';
import { siteReader } from '../tools/site-http.mjs';
import missing from '../tools/site-missing.mjs';
import { sha } from '../tools/site-releases.mjs';
import { archive } from '../tools/site.mjs';
import { buildId, siteId } from '../tools/site-state.mjs';

const headers = readFileSync('site/_headers');
const immutable = 'public, max-age=31536000, immutable, no-transform';
const script = 'backend/dist/backend.js';
const origin = 'https://preview.invalid/';
const miss = (id) => missing.fetch(null, { CF_VERSION_METADATA: { id } });

beforeEach((t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
});

function release(name) {
  const host = sha(name).slice(0, 40);
  const data = Buffer.from(name);
  const files = [script, 'workbench/dist/app.css'].map((path) => ({ path, sha256: sha(data), size: data.length }));
  const build = buildId(files);
  const index = Buffer.from('builds/' + build + '/' + script);
  const version = { schema: 2, build, files, host, workbench: { commit: host }, wasm: { commit: host } };
  version.id = siteId(version, index, headers);
  const output = new Map([
    ['index.html', index],
    ['_headers', headers],
    ['versions.json', Buffer.from(JSON.stringify(version))],
  ]);
  for (const { path } of files) output.set('builds/' + build + '/' + path, data);
  const bytes = archive(output);
  return openSite(bytes, sha(bytes));
}

const previous = ['current', 'previous', 'oldest'].map(release);
const next = release('candidate');
const entryPath = (site) => site.read('index.html').toString();

async function scenario({ candidate = next, fail, restore, environment = 'preview', lag = 0 } = {}) {
  const current = previous[0];
  const before = new Map([
    ['index.html', current.read('index.html')],
    ['versions.json', current.read('versions.json')],
    [
      'site-history.json',
      Buffer.from(JSON.stringify({ schema: 1, environment, entries: previous.map((s) => s.entry) })),
    ],
  ]);
  for (const site of previous) {
    before.set('archives/' + site.entry.sha256 + '.zip', site.bytes);
    for (const [key, bytes] of site.assets) before.set(key, bytes);
  }
  const dirs = { before, stage: new Map(), final: new Map() };
  const calls = [];
  let live = 'before';
  let probes = 0;
  const reader = siteReader(origin, async (url) => {
    const path = url.slice(origin.length) || 'index.html';
    calls.push([live, path]);
    if (live === 'final' && lag) {
      if (path.includes('/missing-') && ++probes <= lag) return miss('stage');
      if (path === 'versions.json' && probes === lag + 1) return new Response(before.get(path));
    }
    const body = dirs[live].get(path);
    if (!body || (live === fail && path === entryPath(next))) return miss(live);
    return new Response(body, { headers: { 'Cache-Control': path.includes('/') ? immutable : 'no-store' } });
  });
  const plan = await prepare(
    { reader, prior: current.version, candidate: restore ? undefined : candidate, environment, restore },
    (path, data, phase = 'final') => {
      assert(!dirs[phase].has(path));
      dirs[phase].set(path, data);
    },
  );
  const events = [];
  const worker = {
    current: () => ({ deployment: String(events.length), version: live }),
    upload: (_, stage) => (stage ? 'stage' : 'final'),
    activate: (version) => {
      events.push(version);
      live = version;
    },
  };
  const run = (opts) =>
    deploy({
      worker,
      reader,
      active: worker.current(),
      prior: current.version,
      plan,
      verify: (check) => check(),
      wait: async () => {},
      pause: async () => {},
      confirm: async () => {},
      ...opts,
    });
  return { dirs, run, events, calls, worker };
}

test('IAD 先返回五次准备版，然后探针先于清单更新，收敛后仍须完整校验', async () => {
  const slow = await scenario({ lag: 5 });
  await slow.run();
  assert.deepEqual(slow.events, ['stage', 'final']);
  const paths = slow.calls.filter(([phase]) => phase === 'final').map(([, path]) => path);
  assert(paths.slice(0, paths.indexOf(entryPath(next))).filter((path) => path.includes('/missing-')).length >= 8);
  assert(paths.includes('archives/' + next.entry.sha256 + '.zip'));
  const stuck = await scenario({ lag: Infinity });
  await assert.rejects(stuck.run(), /传播/);
  assert.deepEqual(stuck.events, ['stage', 'final', 'stage']);
});

test('跨版本取件：旧清单不能服务新 HTML，准备版与最终版能互相服务', async () => {
  const { dirs, run, events, calls } = await scenario();
  const { before, stage, final } = dirs;
  const path = entryPath(next);
  assert(!before.has(path));
  await run({
    wait: async () => {
      assert(calls.some(([phase, key]) => phase === 'stage' && key === path));
      assert.deepEqual(stage.get('index.html'), before.get('index.html'));
      for (const [key, value] of before)
        assert.deepEqual(
          key === 'site-history.json' ? JSON.parse(stage.get(key)) : stage.get(key),
          key === 'site-history.json' ? JSON.parse(value) : value,
        );
    },
  });
  assert.deepEqual(events, ['stage', 'final']);
  assert.equal(final.get('index.html').toString(), path);
  assert.equal(stage.get(path).toString(), 'candidate');
  assert.equal(final.get(stage.get('index.html').toString()).toString(), 'current');
  assert(final.has(entryPath(previous[1])));
  assert(!final.has(entryPath(previous[2])));
  assert.equal(calls.filter(([phase, key]) => phase === 'stage' && key === path).length, 2);
});

test('准备缺件不发新入口，切后缺件撤到含新资源的旧入口', async () => {
  for (const fail of ['stage', 'final']) {
    const { run, events, dirs } = await scenario({ fail });
    await assert.rejects(run(), /backend\.js 404/);
    const record = JSON.parse(console.error.mock.calls.at(-2).arguments[0]);
    assert.equal(record.url, origin + entryPath(next));
    assert.equal(record.status, 404);
    assert.equal(record.size, 0);
    assert.equal(record['x-lau-version'], fail);
    assert.equal(record['cache-control'], 'no-store');
    assert.deepEqual(events, fail === 'stage' ? ['stage', 'before'] : ['stage', 'final', 'stage']);
    const restored = dirs[events.at(-1)];
    assert.deepEqual(restored.get('index.html'), previous[0].read('index.html'));
    if (fail === 'final') assert(restored.has(entryPath(next)));
  }
});

test('旧配置或别的版本返回的 404 不能作为就绪证据', async () => {
  const old = siteReader(
    origin,
    async () =>
      new Response(null, {
        status: 404,
        headers: { 'Cache-Control': immutable, 'X-LAU-Version': 'stage' },
      }),
  );
  await assert.rejects(old.missing(next.entry.build, 'stage'), /no-store/);
  const other = siteReader(origin, async () => miss('other'));
  await assert.rejects(other.missing(next.entry.build, 'stage'), /other/);
});

test('准备后配对过期不切入口，其他部署接手不覆盖', async () => {
  const stale = await scenario();
  let confirms = 0;
  await assert.rejects(
    stale.run({
      confirm: () => {
        if (++confirms === 2) throw Error('过期');
      },
    }),
    /过期/,
  );
  assert.deepEqual(stale.events, ['stage', 'before']);
  const takeover = await scenario();
  await assert.rejects(takeover.run({ wait: () => takeover.worker.activate('before') }));
  assert.deepEqual(takeover.events, ['stage', 'before']);
});

test('同包只验，历史恢复仍保留当前目录和全部归档', async () => {
  const same = await scenario({ candidate: previous[0] });
  await same.run();
  assert.deepEqual(same.events, []);
  const restore = await scenario({ restore: previous[2].entry.sha256, environment: 'production' });
  await restore.run();
  assert.deepEqual(restore.events, ['stage', 'final']);
  assert.deepEqual(restore.dirs.final.get('index.html'), previous[2].read('index.html'));
  for (const site of previous) assert(restore.dirs.final.has('archives/' + site.entry.sha256 + '.zip'));
  assert(restore.dirs.final.has(entryPath(previous[0])));
});

// 复现同址默认、绕过缓存、默认。仅模拟样本中明确声明一年有效的缓存。
test('旧空 404 会挡住恢复，未命中不存储且正确资源仍复用', async () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc'));
  assert.equal(config.main, 'tools/site-missing.mjs');
  assert.equal(config.version_metadata.binding, 'CF_VERSION_METADATA');
  assert.match(headers.toString(), /\/builds\/\*\s+Cache-Control: public, max-age=31536000, immutable/);
  for (const legacy of [true, false]) {
    let cached;
    let requests = 0;
    const read = (bypass = false) => {
      if (!bypass && cached) return cached.clone();
      const response =
        ++requests === 1
          ? legacy
            ? new Response(null, { status: 404, headers: { 'Cache-Control': immutable } })
            : miss('old')
          : new Response(next.assets.get(entryPath(next)), { headers: { 'Cache-Control': immutable } });
      if (!bypass && response.headers.get('cache-control') === immutable) cached = response.clone();
      return response;
    };
    assert.equal(read().status, 404);
    assert.equal(await read(true).text(), 'candidate');
    const recovered = read();
    assert.equal(recovered.status, legacy ? 404 : 200);
    if (!legacy) assert.equal(sha(await recovered.text()), next.version.files[0].sha256);
    assert.equal(read().status, recovered.status);
    assert.equal(requests, legacy ? 2 : 3);
  }
});
