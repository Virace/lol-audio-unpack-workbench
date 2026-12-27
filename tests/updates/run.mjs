import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { available, checking } from '../../contract/v1/examples/lau-update.ts';
import { withBrowser } from '../browser.mjs';
import { fixture } from '../waiting/fixture.mjs';

const files = new Map(readdirSync('dist').map((name) => ['/' + name, readFileSync('dist/' + name)]));
const index = files
  .get('/index.html')
  .toString()
  .replace('<head>', '<head><script type="module" src="/test.js"></script>');
files.set('/test.js', readFileSync(new URL('page.mjs', import.meta.url)));
const types = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};
const resources = await fixture().backend.resources();
const done = Promise.withResolvers();
const calls = new Set();
let status = available;
let reads = 0;

function api(path, body, page) {
  const old = page === '/old';
  if (path === 'describe')
    return {
      api: { major: 1, minor: 3 },
      // 首页用合成的低版本复现交接表，实际 pre.1 无此能力，另在 /old 验证。
      backend: { name: 'LAU', version: page === '/en' ? '4.0.0-pre.2' : '4.0.0-pre.1' },
      resources: { format: 1, revision: resources.revision },
      capabilities: {
        sources: ['game'],
        targets: ['champion'],
        selection: 'listing',
        preview: {},
        delivery: { targets: ['download'], formats: ['wem'] },
        features: ['setup', 'profile', ...(old ? [] : ['lauUpdate'])],
      },
    };
  if (path === 'resources') return resources;
  if (path === 'init')
    return { directories: { separator: '/', desktop: false }, paths: {}, clients: [], gamePath: '', task: null };
  if (path === 'profile') return { settings: { ui_language: page === '/en' ? 'en' : 'zh' }, favorites: [] };
  assert.ok(!old, '未声明能力时调用了 ' + path);
  calls.add(path);
  const { revision, release, route } = status;
  switch (path) {
    case 'lau-update-status':
      assert.deepEqual(body, {});
      reads++;
      return status;
    case 'lau-update-notes':
      assert.deepEqual(body, { revision, version: release.version });
      return { text: '更新日志 ' + revision };
    case 'lau-update-reminder':
      assert.deepEqual(body, { revision, version: release.version, action: 'skip' });
      return (status = {
        ...status,
        revision: 'skipped',
        reminder: { skipped_version: release.version, remind_after: null },
      });
    case 'lau-update-settings':
      assert.deepEqual(body, { revision, route: { id: 'preset-ghproxy' } });
      return (status = {
        ...checking,
        phase: 'idle',
        revision: 'changed',
        channel: status.channel,
        route: { ...route, selected: 'preset-ghproxy' },
      });
    case 'check-lau-update':
      assert.deepEqual(body, {});
      return (status = { ...status, phase: 'checking', revision: 'checking' });
    default:
      throw Error('意外操作 ' + path);
  }
}

const server = createServer(async (req, res) => {
  try {
    const path = req.url;
    if (['/', '/en', '/old', '/web'].includes(path)) {
      // 只增加本地驱动脚本。由成品入口选择同源适配器或注入后端。
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', "connect-src 'self'");
      return res.end(
        path === '/web'
          ? '<main style="height:90vh"></main><script type="module" src="/test.js"></script>'
          : index,
      );
    }
    if (files.has(path)) {
      res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
      return res.end(files.get(path));
    }
    if (req.method !== 'POST' || req.headers.origin !== origin) return res.writeHead(403).end();
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    res.setHeader('Content-Type', 'application/json');
    if (path === '/sample') status = body;
    else if (path === '/done') done.resolve(body);
    else if (path.startsWith('/api/')) {
      assert.equal(req.headers['x-workbench'], '1');
      assert.equal(req.headers['content-type'], 'application/json');
      assert.match(req.headers['x-lau-language'], /^(zh|en)$/);
      const page = new URL(req.headers.referer).pathname;
      assert.ok(['/', '/old', '/en'].includes(page), '浏览器后端访问了本机 API');
      return res.end(JSON.stringify(api(path.slice(5), body, page)));
    } else assert.equal(path, '/state');
    res.end(JSON.stringify({ status, reads }));
  } catch (error) {
    res.writeHead(400).end();
    done.reject(error);
  }
});
files.set('/fixture.mjs', readFileSync(new URL('../waiting/fixture.mjs', import.meta.url)));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
try {
  await withBrowser('updates', undefined, async (visit) => {
    const timer = setTimeout(() => done.reject(Error('更新页面检查超时')), 60000);
    try {
      const result = await visit(origin, done.promise);
      console.log(result);
      assert.deepEqual(result.errors, []);
      assert.equal(result.downloads, 7);
      assert.equal(calls.size, 5);
    } finally {
      clearTimeout(timer);
    }
  });
} finally {
  server.close();
  server.closeAllConnections();
}
