import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { checkManifest, sha, ui, wasm } from './site-releases.mjs';
import { unzip } from './site-assets.mjs';

const mib = 1024 * 1024;
const commit = /^[a-f0-9]{40}$/;
const positive = (value) => Number.isSafeInteger(value) && value > 0;

function number(value) {
  assert(typeof value === 'string' && /^[1-9]\d*$/.test(value) && positive(Number(value)), '运行或产物编号无效');
  return Number(value);
}

// 路由、仓库和工作流均由接收方确定。Web 令牌只用于读取 Web 的 main 和 Actions。
function request(repo, route) {
  const { WEB_ACTIONS_TOKEN, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, ...env } = process.env;
  if (repo === wasm) {
    assert(!env.GITHUB_ACTIONS || WEB_ACTIONS_TOKEN, '请配置 WEB_ACTIONS_TOKEN');
    if (WEB_ACTIONS_TOKEN) env.GH_TOKEN = WEB_ACTIONS_TOKEN;
  }
  return execFileSync('gh', ['api', '--method', 'GET', 'repos/' + repo + '/' + route], {
    maxBuffer: 72 * mib,
    stdio: ['ignore', 'pipe', 'inherit'],
    env,
    timeout: 60000,
    windowsHide: true,
  });
}

export function trigger(event, payload) {
  if (event === 'workflow_run') {
    const run = payload.workflow_run;
    assert(run.event === 'push' && run.head_branch === 'main' && run.head_repository.full_name === ui);
    assert(run.path === '.github/workflows/release.yml' && run.conclusion === 'success');
    assert(positive(run.id) && positive(run.run_attempt) && commit.test(run.head_sha));
    return { repo: ui, sha: run.head_sha, run: run.id, attempt: run.run_attempt };
  }
  assert.equal(event, 'workflow_dispatch', '只接收工作台推送成功事件和 Web 通知');
  const fields = payload.inputs;
  assert.deepEqual(Object.keys(fields).sort(), ['web_artifact_id', 'web_run_id', 'web_sha']);
  assert(typeof fields.web_sha === 'string' && commit.test(fields.web_sha), '需要 Web 完整提交');
  return {
    repo: wasm,
    sha: fields.web_sha,
    run: number(fields.web_run_id),
    artifact: number(fields.web_artifact_id),
  };
}

export function actions(get = request) {
  const json = (repo, path) => JSON.parse(get(repo, path));
  function head(repo) {
    const value = json(repo, 'git/ref/heads/main');
    assert(value.ref === 'refs/heads/main' && value.object.type === 'commit' && commit.test(value.object.sha));
    return value.object.sha;
  }

  function source(repo, run, workflow) {
    assert(positive(run.id) && positive(run.run_attempt) && commit.test(run.head_sha));
    assert(run.repository.full_name === repo && run.head_repository.full_name === repo);
    assert(positive(run.repository.id) && run.repository.id === run.head_repository.id);
    assert(run.path === '.github/workflows/' + workflow && run.head_branch === 'main', '工作流或分支不符');
    assert(run.status === 'completed' && run.conclusion === 'success', repo + ' 构建未成功 ' + run.id);
  }

  function artifact(repo, run, name) {
    const list = json(repo, 'actions/runs/' + run.id + '/artifacts?name=' + name);
    assert(list.total_count === 1 && list.artifacts.length === 1, '需要唯一的 ' + name + '，运行 ' + run.id);
    const a = list.artifacts[0];
    const owner = a.workflow_run;
    assert(a.name === name && positive(a.id) && a.expired === false, '产物缺失或已过期 ' + name);
    assert(owner.id === run.id && owner.head_sha === run.head_sha && owner.head_branch === 'main', '产物运行不符');
    assert(owner.repository_id === run.repository.id && owner.head_repository_id === run.repository.id);
    assert(positive(a.size_in_bytes) && a.size_in_bytes <= 72 * mib && /^sha256:[a-f0-9]{64}$/.test(a.digest));
    return {
      repo,
      sha: run.head_sha,
      run: run.id,
      attempt: run.run_attempt,
      artifact: a.id,
      size: a.size_in_bytes,
      digest: a.digest.slice(7),
    };
  }

  function download(input) {
    const bytes = get(input.repo, 'actions/artifacts/' + input.artifact + '/zip');
    assert(
      bytes.length === input.size && sha(bytes) === input.digest,
      'Actions 产物大小或摘要不符 ' + input.artifact,
    );
    return bytes;
  }

  // 只看该提交最近一次 main 推送，不因新构建尚未成功而退到上次成功的提交。
  function latest(repo, ref) {
    assert(commit.test(ref), '需要完整提交');
    const url = 'actions/workflows/release.yml/runs?branch=main&event=push&head_sha=' + ref + '&per_page=1';
    const run = json(repo, url).workflow_runs[0];
    assert(run?.head_sha === ref && run.event === 'push', repo + ' 没有对应的 main 推送 ' + ref);
    return run;
  }

  function candidate(repo, ref, notice) {
    const run = latest(repo, ref);
    if (notice?.repo === repo) {
      assert(notice.sha === ref && notice.run === run.id, '通知不属于当前目标 ' + repo);
      if (notice.attempt) assert.equal(run.run_attempt, notice.attempt, '工作台构建已经重跑');
    }
    source(repo, run, 'release.yml');
    const item = artifact(repo, run, repo === ui ? 'workbench-release' : 'web-release');
    if (notice?.repo === repo && notice.artifact) assert.equal(item.artifact, notice.artifact, 'Web 通知产物不符');
    return item;
  }

  function pair(workbench, web, notice) {
    const front = candidate(ui, workbench, notice);
    const back = candidate(wasm, web, notice);
    return { front, back };
  }

  function current(host, notice) {
    assert.equal(head(ui), host, '工作台宿主已过期');
    const web = head(wasm);
    if (notice) assert.equal(notice.sha, notice.repo === ui ? host : web, '通知已过期');
    return pair(host, web, notice);
  }

  function confirm(expected) {
    assert.deepEqual(pair(expected.front.sha, expected.back.sha), expected, '两端构建已变化');
    assert.equal(head(ui), expected.front.sha, '工作台已更新');
    assert.equal(head(wasm), expected.back.sha, 'Web 已更新');
  }

  function component(input) {
    const repo = input.repo;
    const archive = unzip(download(input), 3, 70 * mib);
    const names = Object.keys(archive);
    const file = names.find((name) => name.endsWith('-manifest.json'));
    assert(file, '缺少构建清单 ' + repo);
    const manifest = checkManifest(repo, archive[file]);
    assert.equal(manifest.commit, input.sha, '清单提交与构建不符 ' + repo);
    const prefix = repo.split('/')[1] + '-' + (repo === ui ? manifest.web : manifest.backend);
    assert.equal(file, prefix + '-manifest.json');
    const files =
      repo === ui
        ? [prefix + '-static.zip', prefix + '-contract.zip']
        : [prefix + '-backend.zip', manifest.resources.name];
    assert.deepEqual(names.sort(), [file, ...files].sort(), '候选附件缺件或含无关文件 ' + repo);
    return { manifest, ref: 'main', digest: sha(archive[file]), read: (name) => archive[name] };
  }

  function verified(previewRun) {
    const id = number(previewRun);
    const run = json(ui, 'actions/runs/' + id);
    assert(run.id === id && ['workflow_run', 'workflow_dispatch'].includes(run.event), '不是测试站运行');
    source(ui, run, 'site-preview.yml');
    const input = artifact(ui, run, 'lauw-site-' + run.run_attempt);
    const files = unzip(download(input), 1, 25 * mib);
    assert.deepEqual(Object.keys(files), ['lauw-site.zip']);
    return { host: input.sha, bytes: Buffer.from(files['lauw-site.zip']) };
  }

  return { pair, current, confirm, component, verified, download };
}
