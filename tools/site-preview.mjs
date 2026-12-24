import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { hash } from 'node:crypto';
import { checkSite } from './site-state.mjs';
import { siteReader } from './site-http.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};
const sha = (bytes) => hash('sha256', bytes);

// 只读取本次组合的公开文件。请求 URL 不参与磁盘路径解析，启动后不会混入重打包的文件。
function snapshot(root) {
  const read = (path) => readFileSync(join(root, path));
  const manifest = read('versions.json');
  const version = JSON.parse(manifest);
  const { gameVersions } = version;
  const assets = checkSite(version, read);
  const index = read('index.html');
  const headers = read('_headers');
  const paths = new Map();
  const policies = new Map();
  let policy;
  for (const line of headers.toString().split(/\r?\n/)) {
    if (line.startsWith('/')) {
      policy = {};
      policies.set(line, policy);
    } else if (line.trim()) {
      const split = line.indexOf(':');
      assert(policy && split > 0);
      policy[line.slice(0, split).trim()] = line.slice(split + 1).trim();
    }
  }
  function add(path, bytes) {
    const rules = policies.get(path.startsWith('/builds/') ? '/builds/*' : path);
    assert(rules?.['Cache-Control'], '缺少缓存策略 ' + path);
    const meta = {
      ...policies.get('/*'),
      ...rules,
      'Content-Type': types[extname(path)] || 'text/plain; charset=utf-8',
      ETag: '"' + sha(bytes) + '"',
    };
    const entry = { bytes, meta };
    paths.set(path, entry);
    if (path.endsWith('/index.html')) paths.set(path.slice(0, -10), entry);
  }
  add('/index.html', index);
  add('/versions.json', manifest);
  if (gameVersions) add(gameVersions.path, read(gameVersions.path.slice(1)));
  for (const [path, data] of assets) add('/' + path, data);
  return { paths, version, index };
}

export async function serve(root, port = '0') {
  assert(root && /^\d+$/.test(port) && Number(port) <= 65535, '需要站点目录和可选端口');
  const { paths, version, index } = snapshot(root);
  const server = createServer((req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    const end = (status) => res.writeHead(status).end();
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
      return end(403);
    if (!['GET', 'HEAD'].includes(req.method)) return end(405);
    const entry = paths.get(req.url.split('?')[0]);
    if (!entry) return end(404);
    const matches = req.headers['if-none-match']
      ?.split(',')
      .some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === entry.meta.ETag);
    // 条件命中没有正文，避免部分客户端在复用回环连接时继续等待上一份内容。
    if (!matches) res.setHeader('Content-Length', entry.bytes.length);
    res.writeHead(matches ? 304 : 200, entry.meta);
    res.end(matches || req.method === 'HEAD' ? undefined : entry.bytes);
  });
  server.listen(Number(port), '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  try {
    await siteReader(url).check(version, index.toString());
  } catch (error) {
    server.close();
    throw error;
  }
  console.log(url, version.id, 'PID', process.pid, 'Ctrl+C 停止');
  return server;
}

if (import.meta.main) await serve(...process.argv.slice(2));
