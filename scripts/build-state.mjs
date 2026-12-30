// Tells the start script whether packages must be installed or the app must be built again.
// Usage: node scripts/build-state.mjs check | save
// "check" prints "install" and "build", each on its own line and only when needed.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const stateFile = join(root, 'storage/runtime/build-state.json');
const generated = /^(node_modules|dist|build|\.next|generated|next-env\.d\.ts)$|\.tsbuildinfo$/;
const outputs = [
  'packages/analytics/dist/index.js',
  'apps/api/src/generated',
  'apps/api/dist/main.js',
  'apps/api/dist/worker.js',
  'apps/web/.next/BUILD_ID',
  'apps/web/public/build/speech/worker.js',
];
const files = (folder) =>
  readdirSync(join(root, folder), { withFileTypes: true })
    .filter((entry) => !generated.test(entry.name))
    .flatMap((entry) =>
      entry.isDirectory() ? files(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`],
    );
const hash = (paths) => {
  const result = createHash('sha256');
  for (const path of paths.sort()) {
    const content = existsSync(join(root, path)) ? readFileSync(join(root, path)) : 'missing';
    result.update(`${path}\0${content.length}\0`).update(content);
  }
  return result.digest('hex');
};
const sources = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  ...files('apps'),
  ...files('packages'),
];
// pnpm keeps a copy of the lockfile it installed, so packages installed for other sources are noticed.
const installed = 'node_modules/.pnpm/lock.yaml';
const manifests = sources.filter((path) => /(^|\/)(package\.json|pnpm-[a-z]+\.yaml)$/.test(path));
const state = {
  packages: existsSync(join(root, installed)) ? hash([...manifests, installed]) : null,
  sources: hash(sources),
  // A build made by hand from other sources changes these times.
  outputs: outputs.every((path) => existsSync(join(root, path)))
    ? outputs.map((path) => statSync(join(root, path)).mtimeMs).join()
    : null,
};
if (process.argv[2] === 'save') {
  mkdirSync(join(root, 'storage/runtime'), { recursive: true });
  writeFileSync(stateFile, JSON.stringify(state));
} else {
  let saved = {};
  try {
    saved = JSON.parse(readFileSync(stateFile, 'utf8'));
  } catch {
    // No readable state: install and build.
  }
  if (!state.packages || state.packages !== saved.packages) console.log('install');
  if (!state.outputs || state.sources !== saved.sources || state.outputs !== saved.outputs)
    console.log('build');
}
