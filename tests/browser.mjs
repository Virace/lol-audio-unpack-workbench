import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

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

export async function withBrowser(scopeName, session, run) {
  const bsk = (...args) =>
    execFileSync('bsk', ['session', ...args], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  let owned;
  if (!session && !process.env.WAITING_CHROME) {
    const scope = scopeName + '-' + randomUUID();
    owned = JSON.parse(bsk('start', '--browser', 'default', '--scope', scope, '--json')).session_id;
    if (!owned) throw Error('未取得专用 BSK 会话');
  }

  try {
    const id = session ?? owned;
    const navigate = id && (await testTab(id));
    return await run((origin, result) =>
      navigate ? Promise.all([navigate(origin + '/'), result]).then(([, data]) => data) : isolated(origin, result),
    );
  } finally {
    if (owned) bsk('stop', owned);
  }
}
