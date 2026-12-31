import { mountWorkbench } from './workbench.js';
import { fixture } from './fixture.mjs';

const report = JSON.parse(sessionStorage.report ?? '{"errors":[],"downloads":0,"rejected":[]}');
const check = (ok, label) => {
  if (!ok) report.errors.push(label);
};
let doc = document;
const query = (selector) => doc.querySelector(selector);
const visible = (selector) => [...doc.querySelectorAll(selector)].find((el) => el.getClientRects().length);
const button = (text) =>
  [...doc.querySelectorAll('dialog button')].find(
    (el) => el.innerText.trim() === text && el.getClientRects().length && !el.disabled,
  );
async function until(label, read) {
  const deadline = performance.now() + 3000;
  while (performance.now() < deadline) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw Error('超时 ' + label + ' ' + doc.body.innerText.slice(-370));
}
async function post(path, data = {}) {
  const response = await fetch(path, { method: 'POST', body: JSON.stringify(data) });
  return response.json();
}
function next(path) {
  sessionStorage.report = JSON.stringify(report);
  location.replace(path);
}

async function withoutUpdates(web) {
  if (web) {
    localStorage.setItem('lau.tour.v1', 'done');
    const { backend } = fixture();
    const instance = mountWorkbench(query('main'), backend);
    await instance.ready;
    doc = query('iframe').contentDocument;
  }
  (await until('关于', () => visible('.identity'))).click();
  await until('关于内容', () => visible('dialog .versions-line'));
  check(!query('.update-panel,.identity[data-update]'), '缺能力仍显示更新');
  if (web) {
    check(
      visible('dialog .get-app')?.href === 'https://github.com/Virace/lol-audio-unpack/releases',
      '网页版发行入口',
    );
    await post('/done', report);
  } else next('/web');
}

// 在实际导航边界记录目标，禁止访问示例附件。
const targets = [];
HTMLAnchorElement.prototype.click = function () {
  targets.push(this.href);
};
window.addEventListener('securitypolicyviolation', (e) => check(false, '意外联网 ' + e.blockedURI));

async function english() {
  (await until('英文新版提示', () => visible('.identity[data-update]'))).click();
  const action = await until('英文下载', () => button('Download update'));
  check(visible('.update-release').innerText.includes('Portable archive'), '英文便携包提示');
  check(!targets.length, '英文页自动取包');
  action.click();
  await until('英文下载目标', () => targets.length);
  check(
    targets.length === 1 &&
      targets[0] ===
        'https://github.com/Virace/lol-audio-unpack/releases/download/v4.0.0-pre.3/lol-audio-unpack-4.0.0-pre.3-win-amd64.zip',
    'pre.2 升级 pre.3 目标错误',
  );
  report.downloads += targets.length;
  next('/old');
}

async function updates() {
  const { status: base } = await post('/state');
  const files = [
    ['win-amd64', 'lol-audio-unpack-4.0.0-pre.2-win-amd64.zip'],
    ['linux-x86_64', 'lol-audio-unpack-4.0.0-pre.2-linux-x86_64.tar.gz'],
    ['macos-arm64', 'lol-audio-unpack-4.0.0-pre.2-macos-arm64.tar.gz'],
  ];
  const root = 'https://github.com/Virace/lol-audio-unpack/releases/download/v4.0.0-pre.2/';
  const manifest = 'https://raw.githubusercontent.com/Virace/lol-audio-unpack/refs/heads/lau-updates/preview.json';
  const proxy = 'https://ghproxy.net/';
  const customPrefix = 'https://proxy.example/cache/';
  const route = {
    ...base.route,
    options: [
      { id: 'github', preview: manifest },
      { id: 'preset-ghproxy', preview: proxy + manifest },
      { id: 'custom', preview: null },
    ],
  };
  const samples = files.map(([platform, filename]) => ({
    ...base,
    route,
    channel: 'preview',
    platform,
    release: { ...base.release, version: '4.0.0-pre.2' },
    asset: { ...base.asset, filename, download_url: root + filename },
  }));
  let revision = 0;
  async function show(sample) {
    const { reads } = await post('/sample', { ...sample, revision: 'test' + ++revision });
    window.dispatchEvent(new Event('focus'));
    await until('读取状态', async () => (await post('/state')).reads > reads);
  }
  const download = () => button('下载新版');
  const badge = () => query('.identity[data-update]');
  async function click(expected) {
    const { reads } = await post('/state');
    check(targets.length === report.downloads, '点击前已有下载');
    (await until('可点下载', download)).click();
    await until('点击后复读', async () => (await post('/state')).reads > reads);
    if (expected) {
      await until('下载目标', () => targets.length > report.downloads);
      check(targets[report.downloads++] === expected, '点击目标不匹配 ' + expected);
    }
  }

  (await until('本机关于', () => visible('.identity'))).click();
  await until('更新面板', () => visible('.update-panel [role=status] div'));
  check(query('.update-release')?.innerText.includes('lol-audio-unpack-4.1.0-win-amd64.zip'), '正式版契约示例');
  if (query('.update-release'))
    await click(
      'https://github.com/Virace/lol-audio-unpack/releases/download/v4.1.0/lol-audio-unpack-4.1.0-win-amd64.zip',
    );
  for (const sample of samples) {
    await show(sample);
    await until(
      '提示或拒绝',
      () => query('.update-failure') || query('.update-release')?.innerText.includes(sample.asset.filename),
    );
    if (!download() || !badge()) {
      check(false, sample.platform + ' 未提示或未提供下载 ' + query('.update-panel').innerText);
      continue;
    }
    check(visible('.update-panel [role=status]').innerText.includes('4.0.0-pre.2'), '目标版本');
    check(visible('.update-release').innerText.includes('便携包'), '中文便携包提示');
    check(visible('.update-release').innerText.includes(sample.asset.sha256), '附件摘要');
    await click(sample.asset.download_url);
  }
  if (report.errors.length) return post('/done', report);

  const [win, linux] = samples;
  const { filename, download_url: url } = win.asset;
  const asset = (filename, download_url = root + filename) => ({
    ...win,
    asset: { ...win.asset, filename, download_url },
  });
  const preset = {
    ...win,
    route: { ...route, selected: 'preset-ghproxy' },
    asset: { ...win.asset, download_url: proxy + url },
  };
  const custom = {
    ...win,
    asset: { ...win.asset, download_url: customPrefix + url },
    route: {
      selected: 'custom',
      prefix: customPrefix,
      options: [route.options[0], route.options[1], { id: 'custom', preview: customPrefix + manifest }],
    },
  };
  function version(value) {
    const name = filename.replace('4.0.0-pre.2', value);
    return {
      ...asset(name, root.replace('4.0.0-pre.2', value) + name),
      release: { ...win.release, version: value },
    };
  }
  const direct = (preview) => ({ ...win, route: { ...route, options: [{ id: 'github', preview }] } });
  const invalid = {
    错平台: { ...win, asset: linux.asset },
    错版本: asset(filename.replace('pre.2', 'pre.3')),
    本体同号: version('4.0.0-pre.1'),
    版本回退: version('3.9.0'),
    未知渠道: { ...win, channel: 'other' },
    错扩展名: asset(filename.replace('.zip', '.tar.gz')),
    旧完整版: asset(filename.replace('.zip', '-full.zip')),
    旧命令行包: asset(filename.replace('.zip', '-cli.zip')),
    错包型: { ...win, package: 'cli' },
    稳定渠道预览包: { ...win, channel: 'stable', route: base.route },
    错标签: asset(filename, url.replace('/v4.0.0-pre.2/', '/v4.0.0-pre.3/')),
    错仓库: asset(filename, url.replace('Virace', 'other')),
    错主机: asset(filename, url.replace('github.com', 'github.com.example')),
    查询参数: asset(filename, url + '?other'),
    地址归一化: asset(filename, root + 'other/../' + filename),
    伪造直连预览: direct(proxy + manifest),
    清单错仓: direct(manifest.replace('Virace', 'other')),
    清单错分支: direct(manifest.replace('lau-updates', 'main')),
    清单错渠道: direct(manifest.replace('preview.json', 'stable.json')),
    清单错路径: direct(manifest.replace('preview.json', 'other/../preview.json')),
    清单查询参数: direct(manifest + '?ref=main'),
    清单错主机: direct(manifest.replace('raw.githubusercontent.com', 'github.com')),
    旧版示例清单: direct('https://github.com/Virace/lol-audio-unpack/releases/latest/download/lau-update.json'),
    附件误用清单: asset(filename, manifest),
    代理清单错渠道: {
      ...preset,
      route: {
        ...preset.route,
        options: [route.options[0], { id: 'preset-ghproxy', preview: proxy + base.route.options[0].preview }],
      },
    },
    代理多余路径: { ...preset, asset: { ...win.asset, download_url: proxy + 'other/' + url } },
    错自定义前缀: { ...custom, route: { ...custom.route, prefix: 'https://proxy.example/' } },
    换线旧地址: { ...preset, asset: win.asset },
  };
  for (const [name, bad] of Object.entries(invalid)) {
    await show(bad);
    await until(name, () => visible('.update-failure'));
    check(!badge() && !visible('.update-release') && !download(), name + ' 仍提供下载');
    report.rejected.push(name);
    await show(win);
    await until('恢复 ' + name, download);
  }
  // 保持修订和附件不变，单独检验点击时是否复核清单。
  const { status } = await post('/state');
  await post('/sample', { ...status, route: invalid.清单错渠道.route });
  await click();
  await until('复读错渠道', () => visible('.update-failure'));
  check(targets.length === report.downloads && !download(), '点击时未复核清单渠道');
  await show(win);
  await until('恢复正确清单', download);
  // 另一窗口已换线。点击必须复读且不能取旧包或改为直接打开新包。
  await post('/sample', { ...custom, revision: 'custom' });
  await click();
  await until('换线后', () => visible('.update-preview') && download());
  check(!targets.includes(customPrefix + url) && targets.length === 4, '点击沿用了旧响应');
  await click(customPrefix + url);
  (await until('跳过', () => button('跳过此版本'))).click();
  await until('已跳过', () => !badge() && button('恢复提醒'));
  await show(win);
  await until('恢复直连', () => badge() && download() && !query('.update-preview'));
  query('.update-routes summary').click();
  const select = query('.update-routes select');
  select.value = 'preset-ghproxy';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  (await until('存线路', () => button('保存线路'))).click();
  await until('清空结果', () => !query('.update-release') && button('检查更新'));
  button('检查更新').click();
  await until('检查中', () => query('.update-panel').innerText.includes('正在检查更新'));
  await post('/sample', { ...preset, revision: 'preset' });
  await until('轮询结果', download);
  check(targets.length === 5, '换线或手查自动取包');
  await click(proxy + url);
  await post('/sample', { ...version('4.0.0-pre.3'), revision: 'next' });
  next('/en');
}
try {
  if (location.pathname === '/') await updates();
  else if (location.pathname === '/en') await english();
  else await withoutUpdates(location.pathname === '/web');
} catch (error) {
  report.errors.push(error.stack);
  await post('/done', report);
}
