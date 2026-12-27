import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import semver from 'semver';
import compatibility from '../contract/v1/compatibility.json' with { type: 'json' };

export const ui = 'Virace/lol-audio-unpack-workbench';
export const wasm = 'Virace/lol-audio-unpack-web';
export const sha = (data) => hash('sha256', data);
const maxBytes = 32 * 1024 * 1024;
const valid = (v) => typeof v === 'string' && semver.valid(v) === v;
const repositoryVersion = (repo, manifest) => (repo === ui ? manifest.web : manifest.backend);

export function checkManifest(repo, bytes) {
  assert(bytes.length <= 2 * 1024 * 1024, '发行清单过大');
  const m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  assert(m.schema === 1 && m.repository === repo && valid(repositoryVersion(repo, m)), '发行来源或版本不符');
  assert(m.commit === null || /^[a-f0-9]{40}$/.test(m.commit), '构建提交格式不符');
  // 同一清单格式可以声明新的协议主版本。自动选包须跳过不兼容版本，损坏的清单仍然中止。
  assert(Number.isSafeInteger(m.api.major) && m.api.major > 0, '无效的 API 主版本');
  if (repo === ui) {
    assert(Number.isSafeInteger(m.resource_format) && m.resource_format > 0);
    assert(m.entry === 'dist/index.html' && m.module === 'dist/workbench.js');
    assert(Number.isSafeInteger(m.api.min_minor) && m.api.min_minor >= 0);
  } else {
    assert(Number.isSafeInteger(m.resources.format) && m.resources.format > 0);
    assert(m.module === 'dist/backend.js' && valid(m.min_workbench));
    assert(Number.isSafeInteger(m.api.minor) && m.api.minor >= 0);
    assert(
      m.resources.name === 'lau-resources-v' + m.resources.format + '.json' &&
        m.resources.repository === 'Virace/lol-audio-unpack',
    );
    assert(/^[a-f0-9]{40}$/.test(m.resources.commit));
  }
  return m;
}

function supportedFrontend(a) {
  return a.api.major === compatibility.api.major && a.resource_format === compatibility.resource_format;
}

export function compatible(a, b) {
  return (
    supportedFrontend(a) &&
    a.api.major === b.api.major &&
    b.api.minor >= compatibility.api.min_minor &&
    a.api.min_minor <= b.api.minor &&
    b.resources.format === a.resource_format &&
    semver.gte(a.web, b.min_workbench)
  );
}

export function local(repo, path) {
  const bytes = readFileSync(path);
  return {
    manifest: checkManifest(repo, bytes),
    digest: sha(bytes),
    read: (name) => readFileSync(join(dirname(path), name)),
  };
}

function api(route, flags = []) {
  return execFileSync('gh', ['api', route, ...flags], {
    maxBuffer: maxBytes,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

// 预览期同时接受公开预发布。不能用 latest，它会排除预发布版本。
function published(repo, tag, preview) {
  const base = 'repos/' + repo;
  const rows = JSON.parse(api(base + '/releases?per_page=100', ['--paginate', '--slurp'])).flat();
  return rows
    .filter(
      (r) =>
        !r.draft &&
        r.tag_name.startsWith('v') &&
        valid(r.tag_name.slice(1)) &&
        (!tag || r.tag_name === tag) &&
        (preview || (!r.prerelease && !semver.prerelease(r.tag_name))),
    )
    .sort((a, b) => semver.rcompare(a.tag_name, b.tag_name))
    .map((row) => {
      const version = row.tag_name.slice(1);
      const prefix = repo.split('/')[1] + '-' + version;
      function read(name) {
        const asset = row.assets.find((f) => f.name === name);
        assert(
          asset && asset.size > 0 && asset.size <= maxBytes && asset.state === 'uploaded',
          '发行附件缺失或异常 ' + name,
        );
        const data = api(base + '/releases/assets/' + asset.id, ['-H', 'Accept: application/octet-stream']);
        assert(
          data.length === asset.size && asset.digest === 'sha256:' + sha(data),
          'GitHub 附件摘要不符 ' + name,
        );
        return data;
      }
      let cached;
      return () => {
        if (cached) return cached;
        const bytes = read(prefix + '-manifest.json');
        const manifest = checkManifest(repo, bytes);
        assert.equal(repositoryVersion(repo, manifest), version);
        assert(
          /^[0-9a-f]{40}$/.test(manifest.commit) &&
            manifest.commit === JSON.parse(api(base + '/commits/' + row.tag_name)).sha,
          '标签提交不符',
        );
        cached = { manifest, ref: row.tag_name, digest: sha(bytes), read };
        return cached;
      };
    });
}

export function select(webTag, backendTag, preview) {
  assert(!!webTag === !!backendTag, '手动指定版本时需要两个完整标签');
  const frontends = published(ui, webTag, preview);
  const backends = published(wasm, backendTag, preview);
  for (const load of frontends) {
    const frontend = load();
    if (!supportedFrontend(frontend.manifest)) continue;
    for (const backend of backends) {
      const candidate = backend();
      if (compatible(frontend.manifest, candidate.manifest)) return [frontend, candidate];
    }
  }
  throw new Error('没有已公开且相互兼容的工作台和 WASM 版本，保留现有网站');
}
