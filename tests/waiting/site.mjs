import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { runChecks, sha } from './server.mjs';
const {
  values: { session, site, trace, full },
} = parseArgs({
  options: {
    full: { type: 'boolean' },
    ...Object.fromEntries(['session', 'site', 'trace'].map((key) => [key, { type: 'string' }])),
  },
});
if (!session || !site)
  throw Error(
    '用法：node tests/waiting/site.mjs --session <BSK 会话> --site <站点 ZIP> [--full] [--trace <新文件>]',
  );
const files = new Map();
const archive = unzipSync(readFileSync(site));
const info = JSON.parse(Buffer.from(archive['versions.json']));
for (const { path, sha256 } of info.files) {
  const bytes = archive['builds/' + info.build + '/' + path];
  if (!bytes || sha(bytes) !== sha256) throw Error('站点文件核对失败 ' + path);
  files.set('/' + path, bytes);
}
console.log(
  JSON.stringify({
    build: info.build,
    web: info.web,
    workbench: info.workbench.commit,
    wasm: info.wasm.commit,
    resources: info.resources.revision,
    files: files.size,
  }),
);

files.set('/live.case.mjs', readFileSync(new URL('live.mjs', import.meta.url)));
await runChecks({
  files,
  session,
  trace,
  plan: ['live'],
  timeout: 240000,
  params: { network: 1, ...(full ? { full: 1 } : {}) },
});
