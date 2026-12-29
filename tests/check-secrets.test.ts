import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

const script = resolve('scripts/check-secrets.mjs');
let repo: string;
// Git exports GIT_DIR and GIT_INDEX_FILE to hooks. Drop them so fixtures never touch the real index.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env, stdio: 'pipe' });
function add(file: string, content: string | Buffer) {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), content);
  git('add', '--force', file);
}
function check(mode = '--staged') {
  const result = spawnSync(process.execPath, [script, mode], { cwd: repo, env, encoding: 'utf8' });
  return { code: result.status, output: result.stdout + result.stderr };
}
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'jobhunt-secrets-'));
  git('init', '--quiet');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

test('accepts ordinary source, placeholders and synthetic addresses', () => {
  add('.env.example', 'OWNER_PASSWORD=replace_with_a_random_owner_password\n');
  add(
    'src/a.ts',
    "const email = 'alex.morgan@example.com';\nconst url = `redis://${host}:6379`;\n",
  );
  expect(check()).toMatchObject({ code: 0 });
});

test.each([
  '.env',
  '.env.local',
  'apps/api/.env.production',
  'storage/resumes/a.txt',
  'backups/x/manifest.json',
  'cv/My Resume.PDF',
  'dump/jobs.dump',
  'keys/server.pem',
  'auth.json',
  'tmp/notes.md',
])('blocks the private path %s', (file) => {
  add(file, 'synthetic\n');
  expect(check().code).toBe(1);
});

test.each([
  ['AI key', ['sk-', 'ant-', 'a1B2c3D4e5F6g7H8i9J0k1'].join('')],
  ['GitHub token', ['gh', 'p_', 'A'.repeat(36)].join('')],
  ['private key', ['-----BEGIN RSA ', 'PRIVATE KEY-----'].join('')],
  ['URL password', ['postgresql://owner', ':', 'hunter2hunter2', '@db/jobs'].join('')],
  ['Windows path', ['C:', 'Users', 'somebody', 'cv.txt'].join('\\')],
  ['email', ['real.person', 'gmail.com'].join('@')],
])('blocks %s without printing it', (_name, value) => {
  add('src/a.ts', `const value = ${JSON.stringify(value)};\n`);
  const result = check();
  expect(result.code).toBe(1);
  expect(result.output).toContain('src/a.ts:1');
  expect(result.output).not.toContain(value);
});

test('blocks exact .env secrets and personal terms, even with the inline opt-out', () => {
  const secret = 'Zx81-local-only-value';
  writeFileSync(join(repo, '.env'), `OWNER_PASSWORD="${secret}"\r\nPOSTGRES_DB=jobhunt\r\n`);
  writeFileSync(join(repo, '.private-terms'), '# mine\nTaras Petrenko\n');
  add('a.txt', `${secret} check-secrets: allow\nWritten by taras petrenko\njobhunt\n`);
  const result = check();
  expect(result.code).toBe(1);
  expect(result.output).toContain('a.txt:1: value of OWNER_PASSWORD');
  expect(result.output).toContain('a.txt:2: personal term');
  expect(result.output).not.toContain(secret);
  expect(result.output).not.toMatch(/petrenko/i);
  expect(result.output).not.toContain('a.txt:3');
});

test('checks the staged version rather than the working tree', () => {
  add('a.ts', `const key = '${['gh', 'p_', 'B'.repeat(36)].join('')}';\n`);
  writeFileSync(join(repo, 'a.ts'), 'clean\n');
  expect(check().code).toBe(1);
  expect(check('--all').code).toBe(1);
});

test('stays fast on one very long line', () => {
  add('long.txt', 'x'.repeat(900 * 1024));
  const started = Date.now();
  expect(check().code).toBe(0);
  expect(Date.now() - started).toBeLessThan(10000);
});

test('allows rule documents and blocks plans, audits and screenshots', () => {
  for (const file of ['README.md', 'docs/workflow.md', 'apps/api/README.md']) add(file, 'Rule\n');
  expect(check().code).toBe(0);
  const blocked = [
    'docs/plan.md',
    'docs/adr/0001.md',
    'docs/a.png',
    'NOTES.md',
    'apps/api/todo.md',
  ];
  for (const file of blocked) add(file, 'text\n');
  const result = check();
  for (const file of blocked) expect(result.output).toContain(`${file}: not on the list`);
});

test('blocks large and unexpected binary files, but allows interface images', () => {
  add('apps/web/public/icon.png', Buffer.from([0x89, 0x50, 0, 1]));
  expect(check().code).toBe(0);
  add('blob.bin', Buffer.from([1, 0, 2]));
  add('big.txt', 'x'.repeat(1024 * 1024 + 1));
  const result = check();
  expect(result.output).toContain('blob.bin: unexpected binary file');
  expect(result.output).toContain('big.txt: larger than 1 MB');
});
