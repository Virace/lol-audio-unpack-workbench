import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export function target(environment, previewOrigin) {
  if (environment === 'production') return { name: 'lauw', origin: 'https://lauw.oogoo.top/' };
  assert(
    environment === 'preview' &&
      /^https:\/\/[a-z0-9-]+\.oogoo\.top$/.test(previewOrigin) &&
      previewOrigin !== 'https://lauw.oogoo.top',
    '请在 preview 环境设置独立的 PREVIEW_ORIGIN，不含尾斜杠',
  );
  return { name: 'lauw-preview', origin: previewOrigin + '/' };
}

export function cloudflare({ name }) {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, RUNNER_TEMP } = process.env;
  assert(token && /^[a-f0-9]{32}$/.test(account), '请检查 ' + name + ' 的 Cloudflare 凭据');
  const url =
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/' + name + '/deployments';
  async function api(body) {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    assert(response.ok, name + ' 部署记录请求失败 HTTP ' + response.status);
    const result = await response.json();
    assert(result.success, name + ' 部署请求失败');
    return result.result;
  }

  async function current() {
    const { deployments } = await api();
    const active = deployments[0];
    assert(
      active?.id && active.versions.length === 1 && active.versions[0].percentage === 100,
      '需要单一的全量部署',
    );
    const version = active.versions[0].version_id;
    assert(uuid.test(version));
    return { deployment: active.id, version };
  }

  function upload(siteId, stage = false) {
    const output = join(RUNNER_TEMP, 'version-' + siteId + '.jsonl');
    const { WEB_ACTIONS_TOKEN, GH_TOKEN, GITHUB_TOKEN, ...env } = process.env;
    execFileSync(
      join(RUNNER_TEMP, 'node_modules/.bin/wrangler'),
      [
        'versions',
        'upload',
        '--config',
        'wrangler.jsonc',
        '--name',
        name,
        '--message',
        'LAUW ' + siteId,
        ...(stage ? ['--assets', 'site-stage'] : []),
      ],
      {
        env: { ...env, WRANGLER_OUTPUT_FILE_PATH: output, WRANGLER_SEND_METRICS: 'false' },
        stdio: 'inherit',
      },
    );
    const records = readFileSync(output, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((row) => row.type === 'version-upload');
    assert(
      records.length === 1 && records[0].worker_name === name && uuid.test(records[0].version_id),
      '上传的 Worker 版本不明',
    );
    return records[0].version_id;
  }

  async function activate(version, message) {
    assert(uuid.test(version));
    await api({
      strategy: 'percentage',
      versions: [{ version_id: version, percentage: 100 }],
      annotations: { 'workers/message': 'LAUW ' + message },
    });
  }
  return { current, upload, activate };
}
