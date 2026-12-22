import { execFileSync, spawnSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { zip } from './zip.mjs';

process.chdir(resolve(import.meta.dirname, '..'));

const repository = 'Virace/lol-audio-unpack-workbench';
const entry = 'dist/index.html';
const modulePath = 'dist/workbench.js';
const declarations = 'dist/workbench.d.ts';
const license = 'licenses/LICENSE';
const contract = 'contract/v1';

// 归档统一用正斜线和跨平台文件名。禁止把链接、系统保留名或其他构建的输出打进包里。
function checkPath(path) {
  for (const part of path.split('/')) {
    if (
      !/^[A-Za-z0-9@+_-][A-Za-z0-9@+_.-]*$/.test(part) ||
      part.endsWith('.') ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(part)
    )
      throw new Error('不支持的归档路径 ' + path);
  }
}

function inspect(path) {
  checkPath(path.replace(/^node_modules\/\.pnpm\//, ''));
  return lstatSync(path);
}

function read(path) {
  const info = inspect(path);
  if (!info.isFile() || !info.size) throw new Error('需要非空的普通文件 ' + path);
  return readFileSync(path);
}

function children(path) {
  if (!inspect(path).isDirectory()) throw new Error('需要普通目录 ' + path);
  return readdirSync(path, { withFileTypes: true }).sort((a, b) => compare(a.name, b.name));
}

function compare(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function pages(version) {
  const files = new Map();
  for (const item of children('dist')) {
    const path = 'dist/' + item.name;
    if (path !== entry && !/\.(js|css|svg)$/.test(path)) throw new Error('无效的页面资源 ' + path);
    files.set(path, read(path));
  }
  const page = files.get(entry)?.toString() ?? '';
  const root = page.match(/<html\b[^>]*>/i)?.[0];
  if (!root || !files.has(modulePath)) throw new Error('请先构建工作台页面和公开入口');
  for (const marker of ['data-web="' + version + '"', 'data-startup="hextech"', 'data-language="auto"']) {
    if (!root.includes(marker) || page.indexOf(marker) !== page.lastIndexOf(marker))
      throw new Error('首页缺少唯一版本或启动标记 ' + marker);
  }
  const resources = new Set();
  for (const [, url] of page.matchAll(/\s(?:src|href)=["']([^"']+)["']/g)) {
    const path = 'dist/' + url.replace(/^\.\//, '');
    if (!files.has(path)) throw new Error('首页引用了包外或缺失的资源 ' + url);
    resources.add(path);
  }
  if (!resources.has('dist/main.js') || ![...resources].some((path) => path.endsWith('.css')))
    throw new Error('首页缺少启动脚本或样式表');
  return files;
}

function addContract(files, path = contract) {
  for (const item of children(path)) {
    const name = path + '/' + item.name;
    if (item.isDirectory()) addContract(files, name);
    else {
      if (!/\.(ts|md|js|json)$/.test(name)) throw new Error('无效的接入资料 ' + name);
      files.set(name, read(name));
    }
  }
}

// 复用启动脚本的 pnpm，避免子进程从 PATH 选中另一个版本。
function pnpm(args, stdio) {
  const cli = process.env.npm_execpath;
  if (!cli) throw new Error('请运行 pnpm run package 或 pnpm run package:dist');
  const script = /\.[cm]?js$/.test(cli);
  return execFileSync(script ? process.execPath : cli, script ? [cli, ...args] : args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio,
  });
}

function productionPackages() {
  // 从完整锁定树的生产入口遍历。--prod 会漏掉同时列在 devDependencies 的可选 peer。
  const tree = pnpm(['list', '--lockfile-only', '--json', '--depth', 'Infinity']);
  // pnpm 只在一处展开重复依赖，完整节点可能位于开发依赖下。
  const expanded = new Map();
  const [root] = JSON.parse(tree, (_, node) => {
    if (node?.path && !node.deduped) expanded.set(node.path, node);
    return node;
  });
  const packages = new Map();
  function visit(node) {
    for (const dep of Object.values({ ...node.dependencies, ...node.optionalDependencies })) {
      const full = expanded.get(dep.path);
      if (!full) throw new Error('依赖树不完整 ' + dep.from);
      const dir = relative(process.cwd(), dep.path).split(sep).join('/');
      if (packages.has(dir)) continue;
      if (!dir.startsWith('node_modules/.pnpm/') || realpathSync(dir) !== resolve(dir))
        throw new Error('无效的依赖目录 ' + dir);
      packages.set(dir, full);
      visit(full);
    }
  }
  visit(root);
  if (!packages.size) throw new Error('没有找到锁定的工作台依赖');
  return [...packages].sort(([, a], [, b]) => compare(a.from, b.from) || compare(a.version, b.version));
}

function addLicenses(files) {
  files.set(license, read('LICENSE'));
  const notices = [
    'LoL Audio Unpack Workbench · AGPL-3.0-only',
    'https://github.com/' + repository,
    '',
    'npm package | version | license | files relative to licenses/',
  ];
  const packages = productionPackages();
  for (const [dir, { from: name, version }] of packages) {
    const entries = children(dir);
    const pkg = JSON.parse(read(dir + '/package.json'));
    if (pkg.name !== name || pkg.version !== version)
      throw new Error('请运行 pnpm install --frozen-lockfile 更新依赖 ' + name);
    const multiple = packages.some(([, dep]) => dep.from === name && dep.version !== version);
    const folder = multiple ? name + '@' + version : name;
    checkPath(folder);
    const licenses = [];
    for (const { name: file } of entries) {
      if (!/^(licen[sc]e|notice|copying)/i.test(file)) continue;
      const target = 'npm/' + folder + '/' + file;
      licenses.push(target);
      files.set('licenses/' + target, read(dir + '/' + file));
    }
    // client-only 的默认浏览器入口为空，npm 包只附带 MIT 声明，没有单独的许可文件。
    if (name === 'client-only' && pkg.version === '0.0.1' && !lstatSync(dir + '/index.js').size)
      licenses.push('empty browser entry');
    if (!licenses.length) throw new Error('依赖缺少许可文件 ' + name);
    notices.push([name, pkg.version, pkg.license, licenses.join(', ')].join(' | '));
  }
  files.set('licenses/THIRD-PARTY.txt', Buffer.from(notices.join('\n') + '\n'));
}

// 没有本仓的 Git 历史或存在本地修改时，只认实际产物摘要，不能借用上层仓库提交号。
function sourceCommit() {
  if (!existsSync('.git')) return null;
  const git = (...args) => spawnSync('git', args, { encoding: 'utf8', windowsHide: true });
  const revision = git('rev-parse', '--verify', 'HEAD');
  if (revision.status !== 0 || !/^[a-f0-9]{40}$/.test(revision.stdout.trim())) return null;
  const status = git('status', '--porcelain');
  return status.status === 0 && !status.stdout ? revision.stdout.trim() : null;
}

function validateVersion(web, commit) {
  const [core, suffix] = web.split(/-([\s\S]*)/);
  if (
    web.length > 100 ||
    !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(core) ||
    suffix?.split('.').some((part) => !/^[A-Za-z0-9-]+$/.test(part) || /^0\d+$/.test(part))
  )
    throw new Error('Web 版本应为三段数字，可带预发布标识');
  const env = process.env;
  if (env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF_TYPE === 'tag') {
    if (
      !commit ||
      env.GITHUB_REPOSITORY !== repository ||
      commit !== env.GITHUB_SHA ||
      'v' + web !== env.GITHUB_REF_NAME
    )
      throw new Error('发布标签、Git 源码和工作台版本必须一致');
  }
}

function archive(name, files) {
  const paths = [...files.keys()].sort();
  if (new Set(paths.map((path) => path.toLowerCase())).size !== paths.length)
    throw new Error('归档含跨平台重名文件');
  const entries = paths.map((path) => ({ path, data: files.get(path) }));
  const data = zip(entries);
  const info = {
    name,
    size: data.length,
    sha256: hash('sha256', data),
    files: entries.map(({ path, data }) => ({ path, size: data.length, sha256: hash('sha256', data) })),
  };
  return { data, info };
}

const { version: web } = JSON.parse(read('package.json'));
if (typeof web !== 'string') throw new Error('package.json 缺少工作台版本');
if (process.argv.includes('--build')) pnpm(['run', 'build'], 'inherit');
const commit = sourceCommit();
validateVersion(web, commit);
const files = pages(web);
if (typeof (await import('../dist/workbench.js')).mountWorkbench !== 'function')
  throw new Error('公开模块没有导出 mountWorkbench');
addLicenses(files);
const prefix = 'lol-audio-unpack-workbench-' + web;
// 与 LAU 离线安装器的静态包读取边界一致。超出时先协调新格式，避免发布无法使用的附件。
const mib = 1024 * 1024;
if (files.size > 2048 || [...files.values()].reduce((total, file) => total + file.length, 0) > 64 * mib)
  throw new Error('静态包超过 2048 个文件或 64 MiB');
const site = archive(prefix + '-static.zip', files);
if (site.info.size > 32 * mib) throw new Error('静态包压缩后超过 32 MiB');
addContract(files);
if (
  !files.has(contract + '/README.md') ||
  !files.has(contract + '/compatibility.json') ||
  !files.has(contract + '/index.ts') ||
  !files.has(contract + '/browser.d.ts') ||
  ![...files.keys()].some((path) => path.startsWith(contract + '/examples/'))
)
  throw new Error('缺少接入指南、声明入口或示例');
const { api, resource_format } = JSON.parse(files.get(contract + '/compatibility.json'));
if (
  api.major !== 1 ||
  !Number.isSafeInteger(api.min_minor) ||
  api.min_minor < 0 ||
  !Number.isSafeInteger(resource_format) ||
  resource_format < 1
)
  throw new Error('无效的工作台 v1 兼容范围');
// TypeScript 宿主默认不解析 JS 注释。只在接入包中为公开模块提供同名声明，指向唯一的类型定义。
files.set(declarations, Buffer.from("export { mountWorkbench } from '../contract/v1/browser';\n"));
const kit = archive(prefix + '-contract.zip', files);
const manifest = {
  schema: 1,
  web,
  commit,
  repository,
  api,
  resource_format,
  entry,
  module: modulePath,
  types: declarations,
  license,
  static: site.info,
  contract: kit.info,
};
const encoded = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
if (encoded.length > 2 * mib) throw new Error('清单超过 2 MiB');

mkdirSync('release', { recursive: true });
if (!lstatSync('release').isDirectory()) throw new Error('release 应为普通目录');
function write(name, data) {
  const target = 'release/' + name;
  const previous = lstatSync(target, { throwIfNoEntry: false });
  if (previous && (!previous.isFile() || previous.nlink !== 1)) throw new Error('无效的生成目标 ' + target);
  writeFileSync(target, data);
  console.log(target);
}
write(site.info.name, site.data);
write(kit.info.name, kit.data);
write(prefix + '-manifest.json', encoded);
