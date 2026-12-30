// Stands in for docker, pnpm and npm. State and calls are files next to this script.
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const bin = dirname(fileURLToPath(import.meta.url));
const stateFile = join(bin, 'state.json');
const state = JSON.parse(readFileSync(stateFile, 'utf8'));
const [tool, ...args] = process.argv.slice(2);
if (tool === 'docker' && args[0] === 'compose') {
  const project = args[1] === '-p' ? args.splice(1, 2)[1] : process.env.COMPOSE_PROJECT_NAME;
  const file = args[1] === '-f' ? args.splice(1, 2)[1] : process.env.COMPOSE_FILE;
  if (project !== 'jobhunt-crm' || file !== join(process.cwd(), 'compose.yaml')) {
    console.error('Unexpected Compose project or file');
    process.exit(1);
  }
}
const call = `${tool} ${args.join(' ')}`;
const has = (...words) => words.every((word) => args.includes(word));
const print = (value) => value !== '' && console.log(value);
const save = () => writeFileSync(stateFile, JSON.stringify(state));
const log = () => appendFileSync(join(bin, 'calls.log'), `${call}\n`);
const write = (path, content) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

if (tool === 'docker') {
  if (!state.dockerRunning) {
    console.error('Cannot connect to the Docker daemon.');
    process.exit(1);
  }
  if (has('context', 'inspect'))
    print(process.env.TEST_DOCKER_ENDPOINT ?? 'npipe:////./pipe/dockerDesktopLinuxEngine');
  else if (args[0] === 'ps') print(has('--all') && state.folder ? 'container-1' : '');
  else if (has('port', 'container-1', '5432/tcp'))
    print(`127.0.0.1:${process.env.TEST_RUNNING_PORT ?? state.postgres}`);
  else if (args[0] === 'inspect')
    print(JSON.stringify({ 'com.docker.compose.project.working_dir': state.folder }));
  else if (has('volume', 'ls')) print(state.volume ? 'jobhunt-crm_postgres_data' : '');
  else if (has('config', 'json'))
    print(
      JSON.stringify({
        name: 'jobhunt-crm',
        volumes: { postgres_data: { name: 'jobhunt-crm_postgres_data' } },
        services: {
          postgres: {
            environment: { POSTGRES_DB: process.env.TEST_DATABASE_NAME ?? 'jobhunt' },
            ports: [
              {
                host_ip: process.env.TEST_BIND_ADDRESS ?? '127.0.0.1',
                target: 5432,
                published: process.env.TEST_PUBLISHED_PORT ?? String(state.postgres),
                protocol: 'tcp',
              },
            ],
          },
        },
      }),
    );
  else if (has('compose', 'ps', '--services')) print(state.services.join('\n'));
  else if (has('compose', 'ps')) print(state.services.includes(args.at(-1)) ? 'container-1' : '');
  else if (has('compose', 'exec')) {
    const query = readFileSync(0, 'utf8');
    print((query.includes('pg_tables') ? state.tables : state.migrations).join('\n'));
  } else if (!has('compose', 'config')) {
    log();
    if (has('volume', 'rm')) Object.assign(state, { volume: false, tables: [], migrations: [] });
    if (has('compose', 'rm')) state.folder = '';
    if (has('compose', 'up')) {
      state.services.push(args.at(-1));
      if (args.at(-1) === 'postgres')
        Object.assign(state, { volume: true, folder: state.folder || process.cwd() });
      if (has('--force-recreate')) state.folder = process.cwd();
    }
    if (has('compose', 'stop')) {
      const named = args.slice(args.indexOf('stop') + 1);
      state.services = state.services.filter((name) => named.length && !named.includes(name));
    }
    save();
  }
} else if (tool === 'npm') {
  if (args[0] === 'prefix') print(bin);
  else {
    log();
    const suffix = process.platform === 'win32' ? '.cmd' : '';
    copyFileSync(join(bin, `pnpm-template${suffix}`), join(bin, `pnpm${suffix}`));
    chmodSync(join(bin, `pnpm${suffix}`), 0o755);
    state.pnpm = args.at(-1).split('@')[1];
    save();
  }
} else if (args[0] === '--version') print(state.pnpm);
else {
  log();
  if (state.failing === args[0]) process.exit(1);
  const server = (port) =>
    `require('node:http').createServer((q, r) => r.end('ok')).listen(${port}, '127.0.0.1');\n`;
  if (args[0] === 'install') write('apps/web/node_modules/next/dist/bin/next', server(state.web));
  if (args[0] === 'db:generate') write('apps/api/src/generated/client.ts', '');
  if (args[0] === 'build') {
    write('packages/analytics/dist/index.js', '');
    write('apps/api/dist/main.js', server(state.api));
    write('apps/api/dist/worker.js', server(state.worker));
    write('apps/web/.next/BUILD_ID', 'build');
    write('apps/web/public/build/speech/worker.js', '');
  }
  if (args[0] === 'db:migrate') {
    if (process.env.TEST_EDIT_DESTINATION)
      write(
        'migration-target',
        `${process.env.DATABASE_HOST}:${process.env.POSTGRES_PORT}/${process.env.POSTGRES_DB}`,
      );
    Object.assign(state, {
      tables: ['_prisma_migrations', 'Company'],
      migrations: ['20260102_baseline'],
    });
    save();
  }
}
