import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildId, buildPath, siteId, checkSite } from './site-state.mjs';
import { ui, wasm, local, select, compatible, sha } from './site-releases.mjs';
import { workbench, webBackend } from './site-assets.mjs';
import { actions, trigger } from './site-actions.mjs';
import { zip } from './zip.mjs';

// 来源只取自已核验的 main 推送或发行标签。本地清单只有提交时不推断分支。
function source({ manifest, ref }) {
  if (!manifest.commit) return '';
  assert(!ref || ref === 'main' || ref === 'v' + (manifest.web ?? manifest.backend));
  return [manifest.commit, ref].filter(Boolean).join(' ');
}

export function assemble(front, back, host) {
  const a = front.manifest,
    b = back.manifest;
  assert(compatible(a, b), '站点需要 API 1.3 或兼容次版本、资源格式 1 和兼容的工作台');
  const assets = new Map();
  for (const [path, data] of workbench(front)) assets.set('workbench/' + path, data);
  const backend = webBackend(back);
  for (const [path, data] of backend.files) assets.set('backend/' + path, data);
  assets.set(b.resources.name, backend.data);
  assets.set('dependencies.json', Buffer.from(JSON.stringify(b.dependencies ?? {})));
  assets.set('start.js', readFileSync('site/start.js'));

  const files = [...assets].map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha(bytes) }));
  const build = buildId(files);
  // 只低优先级预取同一版本目录的 Worker 脚本。没有用户操作时不打开会话，也不请求游戏音频。
  const hints = files
    .filter(({ path }) => /^backend\/.*worker[^/]*\.js$/i.test(path))
    .map(({ path }) => '<link rel="prefetch" as="script" href="./builds/' + build + '/' + path + '">')
    .join('\n  ');
  const page = readFileSync('site/index.html', 'utf8')
    .replaceAll('BUILD_ID', build)
    .replace('WORKBENCH_SOURCE', source(front))
    .replace('WASM_SOURCE', source(back))
    .replace('<!-- WORKER_HINTS -->', hints);
  const headers = readFileSync('site/_headers');
  const inputs = {
    schema: 2,
    build,
    web: a.web,
    backend: b.backend,
    api: b.api,
    resources: b.resources,
    workbench: {
      commit: a.commit,
      manifest: front.digest,
      zip: a.contract.sha256,
      static: a.static.sha256,
      types: a.contract.files.find((f) => f.path === 'contract/v1/index.ts').sha256,
      api: a.api,
    },
    wasm: {
      commit: b.commit,
      manifest: back.digest,
      zip: b.bundle.sha256,
      min_workbench: b.min_workbench,
      dependencies: b.dependencies,
      pairs: backend.pairs,
    },
    host,
    files,
  };
  const id = siteId(inputs, page, headers);
  const version = { id, ...inputs };

  const output = new Map();
  for (const [name, bytes] of assets) output.set(buildPath(version, name), bytes);
  output.set('index.html', Buffer.from(page.replace('SITE_ID', id)));
  output.set('_headers', headers);
  output.set('versions.json', Buffer.from(JSON.stringify(version, null, 2) + '\n'));
  checkSite(version, (file) => output.get(file));
  return { version, output };
}

export function archive(output) {
  return zip([...output].map(([path, data]) => ({ path, data })));
}

function ciHost() {
  const { GITHUB_REPOSITORY, GITHUB_REF, GITHUB_SHA } = process.env;
  assert(GITHUB_REPOSITORY === ui && GITHUB_REF === 'refs/heads/main', '测试站只接受工作台 main');
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), GITHUB_SHA);
  return GITHUB_SHA;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      'out-dir': { type: 'string' },
      serve: { type: 'boolean' },
      port: { type: 'string' },
    },
  });
  const [mode, webInput, backendInput] = positionals;
  assert(!values.port || values.serve, '--port 仅配合 --serve 使用');
  let site;
  if (mode === 'preview') {
    assert(positionals.length === 1 && !Object.keys(values).length);
    const host = ciHost();
    const notice = trigger(process.env.GITHUB_EVENT_NAME, JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH)));
    const github = actions();
    const pair = github.current(host, notice);
    console.log('已定位构建', pair);
    site = assemble(github.component(pair.front), github.component(pair.back), host);
    const bytes = archive(site.output);
    const digest = sha(bytes);
    writeFileSync('lauw-site.zip', bytes, { flag: 'wx' });
    writeFileSync('pair.json', JSON.stringify({ pair, sha256: digest }), { flag: 'wx' });
    const report = [
      'LAUW ' + site.version.id + ' · 仅在本次测试站运行成功后可选用',
      'preview_run = ' + process.env.GITHUB_RUN_ID,
      'site_sha256 = ' + digest,
      ...Object.values(pair).map(
        (p) => `${p.repo} ${p.sha} · run ${p.run}/${p.attempt} · artifact ${p.artifact} · ${p.digest}`,
      ),
    ];
    console.log(report.join('\n'));
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.join('  \n') + '\n');
    return;
  }
  assert(
    positionals.length <= 3 &&
      (mode === 'github' || (['local', 'pair'].includes(mode) && webInput && backendInput)),
    '需要 local <工作台清单> <Web 清单> 或 pair <工作台提交> <Web 提交>',
  );
  if (mode === 'pair') {
    const github = actions();
    const pair = github.pair(webInput, backendInput);
    console.log(pair);
    site = assemble(github.component(pair.front), github.component(pair.back), null);
  } else {
    const inputs =
      mode === 'github'
        ? select(webInput, backendInput, process.env.SITE_CHANNEL === 'preview')
        : [local(ui, webInput), local(wasm, backendInput)];
    site = assemble(...inputs, null);
  }
  const { version, output } = site;
  const target = join(values['out-dir'] ?? 'release', 'site-' + version.id);
  for (const [path, bytes] of output) {
    const file = join(target, path);
    mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file)) assert(readFileSync(file).equals(bytes), '已有组合内容不符，保留原文件 ' + file);
    else writeFileSync(file, bytes, { flag: 'wx' });
  }
  console.log(
    target,
    version.id,
    'Workbench',
    version.web,
    'WASM',
    version.backend,
    '资源',
    version.resources.revision,
  );
  if (values.serve) {
    const { serve } = await import('./site-preview.mjs');
    await serve(target, values.port);
  }
}

if (import.meta.main) await main();
