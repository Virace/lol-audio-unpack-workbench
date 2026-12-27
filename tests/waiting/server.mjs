import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { promisify } from 'node:util';

export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function testTab(session) {
  const bsk = (args) =>
    promisify(execFile)('bsk', [...args, '--session', session], { windowsHide: true, timeout: 30000 });
  const { stdout } = await bsk(['tab', 'list', '--scope', 'agent', '--json']);
  const tab = JSON.parse(stdout).tabs.find((t) => t.active);
  if (!tab) throw Error('未找到 BSK 专用会话的活动标签');
  const target = ['--tab-id', String(tab.tab_id)];
  // 初始空白页不能同步。导航后只在同一测试标签上更新控制上下文。
  let blank = tab.url === 'about:blank';
  return async (url) => {
    const args = ['navigate', url, ...target];
    if (!blank) {
      const result = await bsk(['cooperate', 'sync', ...target, '--json']);
      const { context_id, state } = JSON.parse(result.stdout);
      if (!context_id || state.title !== 'LAU waiting test' || !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(state.url))
        throw Error('需要专用的 BSK 空白页或本地等待检查页');
      args.push('--context', context_id);
    }
    await bsk(args);
    blank = false;
  };
}

// 隔离运行器每组从空配置启动，只打开当前回环测试页，不连接已有浏览器。
async function isolated(origin, result) {
  const base = process.env.RUNNER_TEMP || '.temp';
  mkdirSync(base, { recursive: true });
  const profile = mkdtempSync(resolve(base, 'waiting-'));
  const child = spawn(
    process.env.WAITING_CHROME,
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,900',
      '--user-data-dir=' + profile,
      origin + '/',
    ],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const stopped = new Promise((_, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => reject(Error('浏览器提前退出 ' + (signal ?? code))));
  });
  try {
    return await Promise.race([result, stopped]);
  } finally {
    child.kill();
  }
}

export async function runChecks({ files, session, trace, plan, fault, params = {}, timeout = 70000 }) {
  const types = {
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.json': 'application/json',
    '.html': 'text/html',
    '.css': 'text/css',
    '.wasm': 'application/wasm',
    '.svg': 'image/svg+xml',
  };

  console.log('app.js', sha(files.get('/workbench/dist/app.js')));
  for (const name of [
    'page.mjs',
    'measure.mjs',
    'fixture.mjs',
    'phases.mjs',
    ...plan.map((name) => name + '.case.mjs'),
  ]) {
    if (!files.has('/' + name)) files.set('/' + name, readFileSync(new URL(name, import.meta.url)));
  }
  const reports = [];
  const navigate = session && (await testTab(session));
  for (const scenario of plan) {
    const result = await run(scenario);
    reports.push(result);
    for (const { events, rates, ...row } of result.tests)
      console.log(
        JSON.stringify({
          ...row,
          rates: rates.length,
          starts: events.filter((e) => e[1] === 'record-turn').length,
        }),
      );
    console.log(
      JSON.stringify({
        scenario,
        tests: result.tests.length,
        ms: result.ms,
        errors: result.errors,
        state: result.state,
      }),
    );
    if (result.errors.length || !result.tests.length || result.scenario !== scenario) process.exitCode = 1;
  }
  if (trace) writeFileSync(trace, JSON.stringify(reports), { flag: 'wx' });
  return reports;

  async function run(scenario) {
    const token = randomUUID();
    const done = Promise.withResolvers();
    const server = createServer(async (req, res) => {
      if (req.url === '/' + token && req.method === 'POST' && req.headers.origin === origin) {
        req.setEncoding('utf8');
        let data = '';
        for await (const chunk of req) data += chunk;
        res.end('ok');
        done.resolve(data);
        return;
      }
      if (req.url === '/') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(
          '<!doctype html><title>LAU waiting test</title><style>body{margin:0}main{width:1100px;height:720px}</style><main></main><script type="module" src="/page.mjs?' +
            new URLSearchParams({ token, scenario, fault: fault ?? '', ...params }) +
            '"></script>',
        );
        return;
      }
      const path = req.url.split('?')[0];
      if (!files.has(path)) {
        res.writeHead(path === '/favicon.ico' ? 204 : 404).end();
        return;
      }
      res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
      res.end(files.get(path));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const timer = setTimeout(() => done.reject(Error('未收到浏览器测试结果')), timeout);
    try {
      const data = navigate
        ? (await Promise.all([navigate(origin + '/'), done.promise]))[1]
        : await isolated(origin, done.promise);
      return JSON.parse(data);
    } finally {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
    }
  }
}
