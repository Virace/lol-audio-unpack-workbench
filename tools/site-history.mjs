import assert from 'node:assert/strict';
import { checkSite } from './site-state.mjs';
import { unzip } from './site-assets.mjs';
import { sha, ui } from './site-releases.mjs';

// 首次切换时，旧站没有归档目录。仅接收已核对的两份历史部署，之后从各站自己的目录恢复。
const legacy = [
  {
    artifact: 17910394455,
    size: 980496,
    digest: '113760177dbf261ae0dcdc624b958eca9dd613349dad09c2f3dd2697dcafd4b1',
  },
  {
    artifact: 17910967189,
    size: 971688,
    digest: 'bf0957870379ddb4554bda9a4e5d9fca21854dc86eb0d898355ae5cef3226607',
  },
];
const maxArchive = 25 * 1024 * 1024;
const digest = /^[a-f0-9]{64}$/;
const id = /^[a-f0-9]{24}$/;
const commit = /^[a-f0-9]{40}$/;
const path = (hash) => 'archives/' + hash + '.zip';

export function openSite(bytes, expected) {
  assert(bytes.length <= maxArchive && sha(bytes) === expected, '整站归档过大或 SHA-256 不符');
  const files = unzip(bytes, 2051, 160 * 1024 * 1024);
  const read = (name) => Buffer.from(files[name]);
  const version = JSON.parse(read('versions.json'));
  const assets = checkSite(version, read);
  assert.equal(Object.keys(files).length, assets.size + 3, '整站归档含额外文件');
  const { id, build, host, workbench, wasm, schema } = version;
  assert(
    [host, workbench.commit, wasm.commit].every((value) => commit.test(value)),
    '成品缺少来源提交',
  );
  if (schema === 2) assert.equal(host, workbench.commit, '宿主与工作台构建不符');
  else
    assert(
      legacy.some((item) => item.digest === expected),
      '未知旧版成品',
    );
  return { version, read, assets, bytes, entry: { id, build, sha256: expected, size: bytes.length } };
}

export function promotion(inputs, current, github) {
  const { mode, preview_run, site_sha256, current_id } = inputs;
  assert(id.test(current_id) && current_id === current?.id, '主站已变化或未指定当前组合');
  assert(digest.test(site_sha256), '必须指定整站归档的完整 SHA-256');
  if (mode === 'restore') {
    assert(!preview_run, '恢复只读主站历史，不接收测试运行');
    return;
  }
  assert.equal(mode, 'promote', '主站只接受手动选版或恢复');
  const { host, bytes } = github.verified(preview_run);
  const site = openSite(bytes, site_sha256);
  assert(site.version.schema === 2 && site.version.host === host, '成品与测试运行的宿主不符');
  return site;
}

async function history(reader, prior, environment, github) {
  const response = await reader.get('site-history.json');
  if (response.status === 404) {
    if (!prior && environment === 'preview') return [];
    assert(environment === 'production' && prior?.id === '755be2c74e476f502bb7eb85', '站点缺少归档目录');
    return legacy.map((item, i) => {
      const site = openSite(github.download({ repo: ui, ...item }), item.digest);
      if (i === 0) assert.deepEqual(site.version, prior);
      return { ...site.entry, load: () => site.bytes };
    });
  }
  assert(response.ok, '读取站点归档目录失败 ' + response.status);
  const data = await response.json();
  assert(data.environment === environment && data.schema === 1 && Array.isArray(data.entries));
  const unique = new Set();
  assert(prior && data.entries[0]?.id === prior.id && data.entries[0].build === prior.build, '归档与现站不符');
  return data.entries.map((entry) => {
    const { sha256, size } = entry;
    assert(id.test(entry.id) && id.test(entry.build) && digest.test(sha256) && !unique.has(entry.id));
    assert(Number.isSafeInteger(size) && size > 0 && size <= maxArchive);
    unique.add(entry.id);
    return { ...entry, load: () => reader.read(path(sha256), entry) };
  });
}

// 成品中的入口、清单、缓存规则和组件原样发布。站点自己的历史在归档外维护，避免把测试站历史带入主站。
export async function prepare({ reader, prior, environment, github, candidate, restore }, write) {
  const production = environment === 'production';
  assert(production || environment === 'preview');
  const previous = await history(reader, prior, environment, github);
  if (restore) {
    assert(production && !candidate);
    const selected = previous.find((item) => item.sha256 === restore);
    assert(selected, '指定归档不在主站历史中');
    candidate = openSite(await selected.load(), restore);
  }
  const { entry, version, assets } = candidate;
  if (entry.id === prior?.id) {
    assert.deepEqual(prior, version);
    assert.equal(previous[0].sha256, entry.sha256, '相同组合的归档不一致');
    return { candidate, changed: false };
  }

  const entries = [entry];
  const builds = new Set([entry.build]);
  const staged = new Set();
  const stage = (file, data) => write(file, data, 'stage');
  const catalogFor = (entries) => ({ schema: 1, environment, entries });
  const encode = (data) => Buffer.from(JSON.stringify(data, null, 2) + '\n');
  let current;
  for (const file of ['index.html', '_headers', 'versions.json']) write(file, candidate.read(file));
  for (const [file, data] of assets) write(file, data);
  write(path(entry.sha256), candidate.bytes);
  for (const { load, ...old } of previous) {
    if (old.id === entry.id) assert.deepEqual(old, entry, '相同组合的历史归档不一致');
    // 两次换版后，最早打开的页面仍能按原路径加载。只换宿主且资源不变时不占用一代。
    const retain = builds.size < 3 && !builds.has(old.build);
    // 准备版要保留旧站的完整目录。不能在新入口生效前淘汰最早一代。
    const keepOld = staged.size < 3 && !staged.has(old.build);
    const bytes = old.id === entry.id ? candidate.bytes : await load();
    assert(sha(bytes) === old.sha256 && bytes.length === old.size, '无法保留原站归档');
    stage(path(old.sha256), bytes);
    if (retain || keepOld) {
      const site = openSite(bytes, old.sha256);
      assert.deepEqual(site.entry, old);
      if (old.id === prior.id) {
        assert.deepEqual(site.version, prior);
        current = site;
      }
      if (keepOld) {
        staged.add(old.build);
        for (const [file, data] of site.assets) stage(file, data);
      }
      if (retain) {
        builds.add(old.build);
        for (const [file, data] of site.assets) write(file, data);
      }
    }
    if (old.id === entry.id || (!production && !retain)) continue;
    entries.push(old);
    write(path(old.sha256), bytes);
  }
  const catalog = catalogFor(entries);
  write('site-history.json', encode(catalog));
  if (!prior) return { candidate, changed: true, catalog };
  const original = catalogFor(previous.map(({ load, ...item }) => item));
  for (const file of ['index.html', '_headers', 'versions.json']) stage(file, current.read(file));
  stage('site-history.json', encode(original));
  if (!staged.has(entry.build)) {
    for (const [file, data] of assets) stage(file, data);
  }
  return { candidate, changed: true, catalog, stage: { candidate: current, catalog: original } };
}

export async function checkDeployment(reader, { candidate, catalog }) {
  await reader.check(candidate.version, candidate.read('index.html').toString());
  const response = await reader.get('site-history.json');
  assert(response.ok);
  const data = await response.json();
  if (catalog) assert.deepEqual(data, catalog);
  assert.deepEqual(data.entries[0], candidate.entry);
  await reader.read(path(candidate.entry.sha256), candidate.entry);
}
