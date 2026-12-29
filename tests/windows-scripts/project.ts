import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

const windows = process.platform === 'win32';
const suffix = windows ? '.cmd' : '';
export const powershell = (windows ? ['powershell.exe', 'pwsh.exe'] : ['pwsh'])
  .flatMap((name) => (process.env.PATH ?? '').split(delimiter).map((folder) => join(folder, name)))
  .find((path) => existsSync(path));

export const listen = (port = 0) =>
  new Promise<Server>((done, fail) => {
    const server = createServer().once('error', fail);
    server.listen(port, '127.0.0.1', () => done(server));
  });
async function freePorts(count: number) {
  const servers = await Promise.all(Array.from({ length: count }, () => listen()));
  const ports = servers.map((server) => (server.address() as { port: number }).port);
  await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
  return ports;
}

type State = {
  dockerRunning: boolean;
  folder: string;
  volume: boolean;
  services: string[];
  tables: string[];
  migrations: string[];
  pnpm: string;
  failing: string;
};
type Run = { answers?: string[]; env?: Record<string, string> };

/** A temporary working copy with the real scripts, its own ports and fake docker, pnpm and npm. */
export async function createProject() {
  const base = mkdtempSync(join(tmpdir(), 'jobhunt start-'));
  const root = join(base, 'Job Hunt (copy)');
  const bin = join(base, 'fake bin');
  const [web, api, worker, redis, postgres] = await freePorts(5);
  const ports = { web, api, worker, redis, postgres };
  const withPorts = (text: string) =>
    text
      .replaceAll('43170', String(web))
      .replaceAll('43171', String(api))
      .replaceAll('43172', String(worker))
      .replaceAll('46379', String(redis))
      .replaceAll('45432', String(postgres));
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  cpSync('scripts', join(root, 'scripts'), { recursive: true });
  for (const name of readdirSync('scripts').filter((file) => file.endsWith('.ps1')))
    write(`scripts/${name}`, withPorts(readFileSync(join('scripts', name), 'utf8')));
  // These two talk to a real database server.
  const record = (name: string) =>
    `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(join(bin, 'calls.log'))}, '${name}\\n');\n`;
  write('scripts/runtime-role.mjs', record('runtime-role'));
  write('scripts/backup.mjs', record('backup'));
  write('.env.example', withPorts(readFileSync('.env.example', 'utf8')));
  write('package.json', '{"packageManager":"pnpm@11.21.0","engines":{"node":">=24.0.0"}}');
  write('packages/analytics/src/index.ts', '');
  write('apps/api/src/config.ts', readFileSync('apps/api/src/config.ts', 'utf8'));
  write('apps/api/prisma/migrations/20260102_baseline/migration.sql', '');
  write('apps/api/prisma/migrations/20260103_next/migration.sql', '');
  mkdirSync(join(root, 'apps/web'));
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction');
  symlinkSync(resolve('apps/api/node_modules'), join(root, 'apps/api/node_modules'), 'junction');

  mkdirSync(bin);
  for (const file of ['fake-tools.mjs', 'prelude.ps1'])
    copyFileSync(join('tests/windows-scripts', file), join(bin, file));
  const program = (name: string, command: string) => {
    const text = windows ? `@${command} %*\r\n` : `#!/bin/sh\nexec ${command} "$@"\n`;
    writeFileSync(join(bin, name + suffix), text);
    chmodSync(join(bin, name + suffix), 0o755);
  };
  const fake = (tool: string) => `"${process.execPath}" "${join(bin, 'fake-tools.mjs')}" ${tool}`;
  program('docker', fake('docker'));
  program('npm', fake('npm'));
  program('pnpm', fake('pnpm'));
  program('pnpm-template', fake('pnpm'));
  if (!windows) symlinkSync(process.execPath, join(bin, 'node'));

  const stateFile = join(bin, 'state.json');
  const state = () => JSON.parse(readFileSync(stateFile, 'utf8')) as State;
  const setState = (change: Partial<State>) =>
    writeFileSync(stateFile, JSON.stringify({ ...state(), ...change }));
  writeFileSync(
    stateFile,
    JSON.stringify({
      dockerRunning: true,
      folder: '',
      volume: false,
      services: [],
      tables: [],
      migrations: [],
      pnpm: '11.21.0',
      failing: '',
      ...ports,
    }),
  );

  // Settings of the test environment must not replace the ones in the temporary .env.
  const settings =
    /^(POSTGRES|RUNTIME|REDIS|OPENAI|TEST|COMPOSE)_|^(APP_ROLE|DATABASE_HOST|AI_PROVIDER|STORAGE_PATH|SESSION_SECRET|OWNER_PASSWORD|WEB_ORIGIN|COOKIE_SECURE)$|_PORT$/;
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !settings.test(name) &&
        !/^(path|programfiles|localappdata|docker_host|docker_context)$/i.test(name),
    ),
  );
  const systemFolders = windows
    ? [dirname(process.execPath), join(process.env.SystemRoot ?? '', 'System32')]
    : [];
  const run = (script: string, { answers = [], env = {} }: Run = {}) => {
    const quoted = (path: string) => `'${path.replaceAll("'", "''")}'`;
    const [file, ...args] = script.split(' ');
    const isolate = windows
      ? `$env:ProgramFiles = ${quoted(join(base, 'Program Files'))}; $env:LOCALAPPDATA = ${quoted(join(base, 'Local'))}; `
      : '';
    const command = `${isolate}. ${quoted(join(bin, 'prelude.ps1'))}; & ${quoted(join(root, 'scripts', file))} ${args.join(' ')}; exit $LASTEXITCODE`;
    // Windows services can inherit the PowerShell pipes and keep spawnSync waiting
    // for EOF after the launcher exits. Capture each invocation in its own file.
    const capture = join(base, 'output-' + crypto.randomUUID() + '.log');
    const fd = openSync(capture, 'wx');
    try {
      const result = spawnSync(
        powershell!,
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
        {
          stdio: ['ignore', fd, fd],
          timeout: 120_000,
          cwd: base,
          env: {
            ...inherited,
            PATH: [bin, ...systemFolders].join(delimiter),
            ProgramFiles: join(base, 'Program Files'),
            LOCALAPPDATA: join(base, 'Local'),
            TEST_ANSWERS: answers.join('|'),
            ...env,
          },
        },
      );
      if (result.error) throw result.error;
      return { code: result.status, output: readFileSync(capture, 'utf8') };
    } finally {
      closeSync(fd);
    }
  };
  const callsFile = join(bin, 'calls.log');
  return {
    base,
    root,
    bin,
    ports,
    state,
    setState,
    run,
    write,
    read: (path: string) => readFileSync(join(root, path), 'utf8'),
    exists: (path: string) => existsSync(join(root, path)),
    removeProgram: (name: string) => rmSync(join(bin, name + suffix)),
    /** What the scripts changed or opened since the last look. */
    calls: () => {
      if (!existsSync(callsFile)) return [];
      const lines = readFileSync(callsFile, 'utf8').trim().split('\n');
      rmSync(callsFile);
      return lines;
    },
    remove: () => {
      if (existsSync(join(root, 'storage/runtime'))) run('app.ps1 stop');
      rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
