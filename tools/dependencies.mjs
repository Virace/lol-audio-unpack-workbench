import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, lstatSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 构建和读取锁文件都复用启动脚本的 aube。
export function aube(args, stdio) {
  const cli = process.env.npm_execpath;
  if (!cli || !process.env.npm_config_user_agent?.startsWith('aube/'))
    throw new Error('请通过 aube run 执行构建或打包');
  return execFileSync(cli, args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio,
  });
}

export function productionPackages() {
  // 从完整锁定树的生产入口遍历。--prod 会漏掉同时列在 devDependencies 的可选 peer。
  const tree = aube(['list', '--lockfile-only', '--json', '--depth', 'Infinity']);
  // 通过完整节点解析重复引用，按安装路径区分不同 peer 组合。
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
      if (!dir.startsWith('node_modules/.aube/') || realpathSync(dir) !== resolve(dir))
        throw new Error('无效的依赖目录 ' + dir);
      packages.set(dir, full);
      visit(full);
    }
  }
  visit(root);
  if (!packages.size) throw new Error('没有找到锁定的工作台依赖');
  return [...packages]
    .sort(([, a], [, b]) => compare(a.from, b.from) || compare(a.version, b.version))
    .map(([dir, { from: name, version }]) => {
      const file = dir + '/package.json';
      if (!lstatSync(file).isFile()) throw new Error('需要普通文件 ' + file);
      const pkg = JSON.parse(readFileSync(file, 'utf8'));
      if (pkg.name !== name || pkg.version !== version)
        throw new Error('请运行 aube install --frozen-lockfile 更新依赖 ' + name);
      return { dir, name, version, license: pkg.license };
    });
}
