import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createProject, listen, powershell } from './windows-scripts/project';

const timeout = 180_000;
const baseline = '20260102_baseline';
const erased = 'docker volume rm jobhunt-crm_postgres_data';

it('keeps Windows scripts readable for Windows PowerShell 5.1', () => {
  const files = ['.', 'scripts'].flatMap((folder) =>
    readdirSync(folder)
      .filter((name) => /\.(ps1|cmd)$/.test(name))
      .map((name) => join(folder, name)),
  );
  expect(files).toEqual(
    expect.arrayContaining(['start.cmd', 'stop.cmd', 'reset.cmd', join('scripts', 'start.ps1')]),
  );
  for (const file of files)
    expect(
      [...readFileSync(file)].every((byte) => byte < 128),
      file,
    ).toBe(true);
});

describe.skipIf(!powershell)('Windows scripts', () => {
  let project: Awaited<ReturnType<typeof createProject>>;
  beforeEach(async () => {
    project = await createProject();
  });
  afterEach(() => project.remove(), timeout);
  const url = () => `http://127.0.0.1:${project.ports.web}`;
  const online = (port: number) =>
    fetch(`http://127.0.0.1:${port}`).then(
      (response) => response.ok,
      () => false,
    );
  /** A project that was set up before: settings, database and container exist. */
  const setUp = (change = {}) => {
    expect(project.run('db.ps1 init').code).toBe(0);
    project.setState({
      folder: project.root,
      volume: true,
      services: ['postgres', 'redis'],
      tables: ['_prisma_migrations', 'Company'],
      migrations: [baseline],
      ...change,
    });
  };

  describe('start and stop', () => {
    it(
      'ignores Compose overrides when stopping and starting the local project',
      () => {
        setUp({ services: ['postgres', 'redis', 'api'] });
        const env = { COMPOSE_PROJECT_NAME: 'other', COMPOSE_FILE: 'other.yaml' };
        const start = project.run('start.ps1', { env, answers: ['1'] });
        expect(start, start.output).toMatchObject({ code: 0 });
        expect(project.calls()).toContain('docker compose --profile app stop api worker web');
        const stop = project.run('stop.ps1', { env });
        expect(stop, stop.output).toMatchObject({ code: 0 });
        expect(project.calls()).toEqual(['docker compose --profile app stop']);
      },
      timeout,
    );

    it(
      'sets everything up once, then only opens the browser, and builds again only after a change',
      async () => {
        const first = project.run('start.ps1', { answers: ['1', ''] });
        expect(first, first.output).toMatchObject({ code: 0 });
        expect(project.calls()).toEqual([
          'pnpm install --frozen-lockfile',
          'pnpm db:generate',
          'pnpm build',
          'docker compose up --detach --wait --wait-timeout 120 postgres',
          'pnpm db:migrate',
          'runtime-role',
          'docker compose --profile app up --detach --wait --wait-timeout 120 redis',
          `open ${url()}`,
        ]);
        const password = /^OWNER_PASSWORD=(.+)$/m.exec(project.read('.env'))![1];
        expect(password).toMatch(/^[0-9a-f]{64}$/);
        expect(first.output).toContain('scripts\\show-password.cmd');
        expect(first.output).toContain(password);
        const { web, api, worker } = project.ports;
        for (const port of [web, api, worker]) expect(await online(port)).toBe(true);

        const second = project.run('start.ps1');
        expect(second.code).toBe(0);
        expect(second.output).toContain('already running');
        expect(second.output).not.toContain(password);
        expect(project.calls()).toEqual([`open ${url()}`]);

        project.write('apps/api/src/changed.ts', 'export {};');
        expect(project.run('start.ps1').output).toContain('files were changed');
        expect(project.calls()).toEqual([`open ${url()}`]);

        expect(project.run('stop.ps1').code).toBe(0);
        expect(project.calls()).toEqual(['docker compose --profile app stop']);
        for (const port of [web, api, worker]) expect(await online(port)).toBe(false);

        expect(project.run('start.ps1').code).toBe(0);
        const changed = project.calls();
        expect(changed).toContain('pnpm build');
        expect(changed).not.toContain('pnpm install --frozen-lockfile');

        project.run('stop.ps1');
        project.calls();
        const unchanged = project.run('start.ps1 -Autostart');
        expect(unchanged, unchanged.output).toMatchObject({ code: 0 });
        expect(unchanged.output).not.toContain('ASK');
        expect(project.calls()).toEqual([
          'docker compose up --detach --wait --wait-timeout 120 postgres',
          'pnpm db:migrate',
          'runtime-role',
          'docker compose --profile app up --detach --wait --wait-timeout 120 redis',
        ]);
      },
      timeout,
    );

    it(
      'leaves a different program alone when Windows gave it a remembered process number',
      () => {
        const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
        try {
          project.write('storage/runtime/api.pid', String(other.pid));
          expect(project.run('stop.ps1').code).toBe(0);
          expect(() => process.kill(other.pid!, 0)).not.toThrow();
          expect(project.exists('storage/runtime/api.pid')).toBe(false);
        } finally {
          other.kill();
        }
      },
      timeout,
    );

    it(
      'names a missing program and the next step without changing anything',
      () => {
        const env = { PATH: project.bin };
        project.setState({ pnpm: '9.0.0' });
        const pnpm = project.run('start.ps1');
        expect(pnpm.code).toBe(1);
        expect(pnpm.output).toContain('pnpm 11.21.0 is not installed. Double-click start.cmd');
        project.removeProgram('docker');
        project.setState({ pnpm: '11.21.0' });
        const docker = project.run('start.ps1');
        expect(docker.code).toBe(1);
        expect(docker.output).toContain('https://www.docker.com/products/docker-desktop/');
        if (process.platform !== 'win32') project.removeProgram('node');
        const node = project.run('start.ps1', { env });
        expect(node.code).toBe(1);
        expect(node.output).toContain('Install Node.js 24 LTS from https://nodejs.org');
        expect(project.calls()).toEqual([]);
        expect(project.exists('.env')).toBe(false);
      },
      timeout,
    );

    it(
      'installs pnpm after a question and starts Docker Desktop',
      () => {
        setUp({ dockerRunning: false });
        project.removeProgram('pnpm');
        project.write('../Program Files/Docker/Docker/Docker Desktop.exe', '');
        const result = project.run('start.ps1', { answers: ['1'] });
        expect(result, result.output).toMatchObject({ code: 0 });
        expect(project.calls().slice(0, 3)).toEqual([
          'npm install --global pnpm@11.21.0',
          'open Docker Desktop',
          'pnpm install --frozen-lockfile',
        ]);
      },
      timeout,
    );

    it(
      'names an occupied port before it installs or builds',
      async () => {
        const server = await listen(project.ports.api);
        try {
          const result = project.run('start.ps1');
          expect(result.code).toBe(1);
          expect(result.output).toContain(`Port ${project.ports.api} is needed for JobHunt`);
          expect(project.calls()).toEqual([]);
          expect(server.listening).toBe(true);
        } finally {
          server.close();
        }
      },
      timeout,
    );

    it(
      'stops the app containers only after a question',
      () => {
        setUp({ services: ['postgres', 'redis', 'api', 'web'] });
        const refused = project.run('start.ps1');
        expect(refused.code).toBe(1);
        expect(refused.output).toContain('already runs inside Docker (api, web)');
        expect(project.calls()).toEqual([]);
        expect(project.run('start.ps1', { answers: ['1'] }).code).toBe(0);
        expect(project.calls()[0]).toBe('docker compose --profile app stop api worker web');
      },
      timeout,
    );

    it(
      'does not run twice at the same time',
      () => {
        project.write(
          'scripts/twice.ps1',
          '. (Join-Path $PSScriptRoot common.ps1); $lock = Enter-AppLock; & (Join-Path $PSScriptRoot start.ps1)',
        );
        const result = project.run('twice.ps1');
        expect(result.code).toBe(1);
        expect(result.output).toContain('being started or stopped in another window');
        expect(project.calls()).toEqual([]);
      },
      timeout,
    );

    it(
      'reports a failed build in plain words and builds again next time',
      () => {
        setUp({ failing: 'build' });
        const failed = project.run('start.ps1');
        expect(failed.code).toBe(1);
        expect(failed.output).toContain('The app could not be built');
        project.calls();
        project.setState({ failing: '' });
        expect(project.run('start.ps1').code).toBe(0);
        expect(project.calls()).toContain('pnpm build');
      },
      timeout,
    );

    it(
      'does not touch the database of another folder and never replaces lost settings',
      () => {
        const other = join(project.base, 'other');
        project.write('../other/README.md', '');
        project.setState({ folder: other, volume: true, services: ['postgres'] });
        const start = project.run('start.ps1');
        expect(start.code).toBe(1);
        expect(start.output).toContain(`already set up in another folder: ${other}`);
        expect(project.run('stop.ps1').output).toContain('belongs to another folder');
        project.setState({ folder: project.root });
        const lost = project.run('start.ps1');
        expect(lost.code).toBe(1);
        expect(lost.output).toContain('.env with your passwords is missing');
        expect(project.exists('.env')).toBe(false);
        expect(project.calls()).toEqual([]);
      },
      timeout,
    );

    it(
      'saves a backup and erases a database from an older version after one yes',
      () => {
        setUp({ migrations: ['20250101_initial'] });
        const refused = project.run('start.ps1', { answers: ['0'] });
        expect(refused.code).toBe(1);
        expect(refused.output).toContain('created by an older version of JobHunt');
        expect(refused.output).toContain('Nothing was erased');
        // Enter alone is asked once more and then means no.
        const empty = project.run('start.ps1', { answers: ['', ''] });
        expect(empty.code).toBe(1);
        expect(empty.output.split('ASK ')).toHaveLength(3);
        const before = project.calls();
        expect(before).not.toContain('backup');
        expect(before).not.toContain(erased);
        expect(before).not.toContain('pnpm db:migrate');

        const reset = project.run('start.ps1', { answers: ['', '1'] });
        expect(reset, reset.output).toMatchObject({ code: 0 });
        expect(reset.output).not.toContain("Type 'reset");
        const calls = project.calls();
        expect(calls.indexOf('backup')).toBeGreaterThan(-1);
        expect(calls.indexOf('backup')).toBeLessThan(calls.indexOf(erased));
        expect(calls.at(-1)).toBe(`open ${url()}`);
      },
      timeout,
    );
  });

  describe('a start from zero', () => {
    it(
      'asks once, saves a backup, erases the database and starts the new version',
      () => {
        setUp();
        expect(project.run('start.ps1').code).toBe(0);
        const refused = project.run('start.ps1 -Reset', { answers: ['0'] });
        expect(refused.code).toBe(1);
        expect(refused.output).toContain('Nothing was erased');
        expect(project.calls()).not.toContain('backup');
        expect(project.calls()).not.toContain(erased);

        const known = project.calls().length;
        const done = project.run('start.ps1 -Reset', { answers: ['1'] });
        expect(done, done.output).toMatchObject({ code: 0 });
        const calls = project.calls().slice(known);
        expect(calls.indexOf('backup')).toBeGreaterThan(-1);
        expect(calls.indexOf('backup')).toBeLessThan(calls.indexOf(erased));
        expect(calls.at(-1)).toBe(`open ${url()}`);
      },
      timeout,
    );
  });
  describe('database reset', () => {
    it.each([
      ['stopped', []],
      ['running on another port', ['postgres']],
    ] as const)(
      'leaves the database untouched when its port is occupied and postgres is %s',
      async (_, services) => {
        setUp({ services });
        const server = await listen(project.ports.postgres);
        try {
          const result = project.run('db.ps1 reset', {
            answers: ['reset jobhunt-crm'],
            env: { TEST_RUNNING_PORT: '1' },
          });
          expect(project.calls()).toEqual([]);
          expect(result.code).not.toBe(0);
          expect(result.output).toContain(`Port ${project.ports.postgres}`);
        } finally {
          server.close();
        }
      },
      timeout,
    );

    it.each([
      ['TEST_DATABASE_NAME', 'different_database'],
      ['TEST_PUBLISHED_PORT', '1'],
      ['TEST_BIND_ADDRESS', '0.0.0.0'],
    ])(
      'rejects a different Compose endpoint before confirmation (%s)',
      (name, value) => {
        setUp();
        const result = project.run('db.ps1 reset', {
          answers: ['reset jobhunt-crm'],
          env: { [name]: value },
        });
        expect(result.code).not.toBe(0);
        expect(result.output).not.toContain('ASK');
        expect(project.calls()).toEqual([]);
      },
      timeout,
    );

    it(
      'keeps the verified endpoint occupied by project postgres when settings change',
      async () => {
        setUp();
        const server = await listen(project.ports.postgres);
        try {
          const result = project.run('db.ps1 reset', {
            answers: ['reset jobhunt-crm'],
            env: { TEST_EDIT_DESTINATION: '1' },
          });
          expect(result.code, result.output).toBe(0);
        } finally {
          server.close();
        }
        expect(project.read('.env')).toContain('DATABASE_HOST=database.example.com');
        expect(project.read('migration-target')).toBe(
          `127.0.0.1:${project.ports.postgres}/jobhunt`,
        );
      },
      timeout,
    );

    it.each([
      ['DOCKER_HOST', 'tcp://docker.example.com:2376'],
      ['TEST_DOCKER_ENDPOINT', 'ssh://docker.example.com'],
      ['TEST_DOCKER_ENDPOINT', 'npipe:////server/pipe/docker_engine'],
      ['TEST_DOCKER_ENDPOINT', 'invalid'],
    ])(
      'rejects an unsafe Docker destination before confirmation (%s=%s)',
      (name, endpoint) => {
        setUp();
        const result = project.run('db.ps1 reset', {
          answers: ['reset jobhunt-crm'],
          env: { [name]: endpoint },
        });
        expect(project.calls()).toEqual([]);
        expect(result.code).not.toBe(0);
        expect(result.output).toContain('local Docker');
        expect(result.output).not.toContain('ASK');
      },
      timeout,
    );

    it.each(['file', 'shell'])(
      'rejects a non-local migration host from the %s before confirmation',
      (source) => {
        setUp();
        const host = 'database.example.com';
        if (source === 'file')
          project.write('.env', `${project.read('.env')}\nDATABASE_HOST=${host}\n`);
        const result = project.run('db.ps1 reset', {
          answers: ['reset jobhunt-crm'],
          env: source === 'shell' ? { DATABASE_HOST: host } : {},
        });
        expect(result.code).not.toBe(0);
        expect(result.output).toContain('DATABASE_HOST');
        expect(result.output).not.toContain(host);
        expect(result.output).not.toContain('ASK');
        expect(project.calls()).toEqual([]);
      },
      timeout,
    );

    it(
      'erases only after the typed confirmation and creates the database again',
      () => {
        setUp();
        const cancelled = project.run('db.ps1 reset', { answers: ['reset'] });
        expect(cancelled.output).toContain('Cancelled. Nothing was erased.');
        expect(cancelled.output).toContain(`Project folder: ${project.root}`);
        expect(cancelled.output).toContain('node scripts/backup.mjs verify');
        expect(project.calls()).toEqual([]);

        const done = project.run('db.ps1 reset', { answers: ['reset jobhunt-crm'] });
        expect(done, done.output).toMatchObject({ code: 0 });
        expect(project.calls()).toEqual([
          'docker compose --profile app stop api worker web',
          'docker compose rm --stop --force postgres',
          erased,
          'docker compose up --detach --wait --wait-timeout 120 postgres',
          'pnpm db:migrate',
          'runtime-role',
        ]);
      },
      timeout,
    );

    it(
      'refuses the database of another working copy',
      () => {
        setUp({ folder: join(project.base, 'personal copy') });
        const result = project.run('db.ps1 reset', { answers: ['reset jobhunt-crm'] });
        expect(result.code).not.toBe(0);
        expect(result.output).not.toContain('ASK');
        expect(result.output).toContain('another copy of the project');
        expect(project.calls()).toEqual([]);
      },
      timeout,
    );

    it.each([
      [/^RUNTIME_DATABASE_USER=\r?\nRUNTIME_DATABASE_PASSWORD=$/m, 'RUNTIME_DATABASE_USER=postgres\nRUNTIME_DATABASE_PASSWORD=synthetic-runtime-password', 'RUNTIME_DATABASE_USER'], // prettier-ignore
      [/^OWNER_PASSWORD=.*$/m, 'OWNER_PASSWORD=', 'OWNER_PASSWORD'],
      [/^POSTGRES_PORT=.*$/m, '$&\nPOSTGRES_PORT = 15432', 'POSTGRES_PORT'],
      [/^SESSION_SECRET=.*$/m, 'SESSION_SECRET=replace_with_a_random_session_secret', 'SESSION_SECRET'], // prettier-ignore
    ])(
      'checks settings before it asks: %s',
      (from, to, name) => {
        setUp();
        const env = project.read('.env');
        const wrong = env.replace(from, to);
        expect(wrong !== env).toBe(true);
        project.write('.env', wrong);
        const result = project.run('db.ps1 reset', { answers: ['reset jobhunt-crm'] });
        expect(result.code).not.toBe(0);
        expect(result.output).toContain(`wrong settings in .env: ${name}`);
        expect(result.output).not.toContain('ASK');
        expect(project.calls()).toEqual([]);
      },
      timeout,
    );
  });

  it(
    'creates the database container again when the project folder was moved',
    () => {
      setUp({ folder: join(project.base, 'old place') });
      expect(project.run('db.ps1 start').code).toBe(0);
      expect(project.calls()).toEqual([
        'docker compose up --detach --wait --wait-timeout 120 --force-recreate postgres',
      ]);
      expect(project.state().volume).toBe(true);
    },
    timeout,
  );

  it(
    'creates the desktop shortcut and turns starting with Windows on and off',
    () => {
      const env = { TEST_SHORTCUTS: '1' };
      project.write('../fake bin/Desktop/x', '');
      project.write('../fake bin/Startup/x', '');
      const link = (place: string) => `../fake bin/${place}/JobHunt.lnk`;
      expect(project.run('shortcut.ps1 desktop', { env }).code).toBe(0);
      expect(JSON.parse(project.read(link('Desktop')))).toMatchObject({
        TargetPath: join(project.root, 'start.cmd'),
        WorkingDirectory: project.root,
        Arguments: '',
      });
      expect(project.run('shortcut.ps1 autostart', { env }).output).toContain('is OFF');
      expect(project.exists(link('Startup'))).toBe(false);
      project.run('shortcut.ps1 autostart', { env, answers: ['1'] });
      expect(JSON.parse(project.read(link('Startup')))).toMatchObject({ Arguments: '-Autostart' });
      const off = project.run('shortcut.ps1 autostart', { env, answers: ['1'] });
      expect(off.output).toContain('is ON');
      expect(project.exists(link('Startup'))).toBe(false);
      expect(project.exists(link('Desktop'))).toBe(true);
    },
    timeout,
  );
});
