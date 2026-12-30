// A standalone restore drill. No Compose project, application configuration or host ports.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { localEngine, postgres } from './backup-postgres.mjs';
import { backupFailure, createBackup, recover, destination } from './backup-store.mjs';

const engine = await localEngine();
const docker = (...args) =>
  execFileSync('docker', [...engine, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
const root = await mkdtemp(join(tmpdir(), 'jobhunt-drill-'));
const database = 'jobhunt_e2e';
const image =
  'postgres:17.11-bookworm@sha256:639ab7ceb90e13123085b741fb31ef493fba25463002f6da665352e7b534b652';
const container = docker(
  'run',
  '--rm',
  '--network',
  'none',
  '-d',
  '-e',
  'POSTGRES_HOST_AUTH_METHOD=trust',
  '-e',
  'POSTGRES_DB=' + database,
  image,
);
assert.match(container, /^[0-9a-f]{64}$/);
try {
  const db = postgres(engine, container, 'postgres', database);
  for (let i = 0; i < 60; i++) {
    try {
      docker('exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres');
      break;
    } catch {
      await delay(500);
    }
  }
  const storage = join(root, 'synthetic'),
    dest = join(root, 'destination');
  await mkdir(storage);
  await mkdir(dest);
  const folder = await destination(dest, storage);
  await assert.rejects(destination(storage, storage), { code: 'UNSAFE_FOLDER' });
  await assert.rejects(destination(join(root, 'missing'), storage), { code: 'ENOENT' });
  const options = { folder, storage, keep: 1, series: 'synthetic' };
  const content = Buffer.from('%PDF-1.7\nSynthetic file\n%%EOF');
  const hash = (data) => createHash('sha256').update(data).digest('hex');
  await writeFile(join(storage, 'fixture.pdf'), content);
  await db.sql(
    database,
    `CREATE TABLE "ResumeArtifact"("storageKey" text,checksum text);
 INSERT INTO "ResumeArtifact" VALUES ('fixture.pdf','${hash(content)}');
 CREATE TABLE records(id int, title text); INSERT INTO records VALUES (1,'First'),(2,'Second');`,
  );
  const query = 'SELECT * FROM records ORDER BY id';
  const before = await db.sql(database, query);
  const manual = await createBackup(db, { folder, storage });
  assert.equal((await recover(db, manual)).count, 1);
  const good = await createBackup(db, options);
  await db.sql(database, "INSERT INTO records VALUES (3,'Newer')");
  const restored = await recover(db, good, true);
  assert.equal(await db.sql(restored.target, query), before);
  assert.equal(await db.sql(database, 'SELECT count(*) FROM records'), '3');
  assert.equal(hash(await readFile(join(restored.output, 'fixture.pdf'))), hash(content));
  const interrupted = {
    ...db,
    dump: async (file) => {
      await writeFile(file, 'incomplete');
      throw Object.assign(new Error(), { code: 'ENOSPC' });
    },
  };
  await assert.rejects(
    createBackup(interrupted, options),
    (e) => backupFailure(e) === 'BACKUP_FULL',
  );
  assert.equal(backupFailure({ code: 'ENOENT' }), 'BACKUP_FOLDER');
  await writeFile(join(storage, 'fixture.pdf'), 'different');
  await assert.rejects(createBackup(db, options), { code: 'INVALID_COPY' });
  assert.equal((await recover(db, good)).count, 1);
  await writeFile(join(storage, 'fixture.pdf'), content);
  const other = await createBackup(db, { ...options, series: 'another' });
  const latest = await createBackup(db, options);
  const names = await readdir(folder);
  assert(names.includes(basename(manual)));
  assert(!names.includes(basename(good)));
  assert(names.includes(basename(other)) && names.includes(basename(latest)));
  assert(names.includes(basename(restored.output)));
  assert.equal((await recover(db, latest)).count, 1);
  const noDatabase = { sql: () => assert.fail('Corrupt copy reached PostgreSQL') };
  await writeFile(join(latest, 'resumes', 'fixture.pdf'), 'corrupt');
  await assert.rejects(recover(noDatabase, latest, true), { code: 'INVALID_COPY' });
  await writeFile(join(latest, 'resumes', 'fixture.pdf'), content);
  await writeFile(join(latest, 'database.dump'), 'corrupt');
  await assert.rejects(recover(noDatabase, latest, true), { code: 'INVALID_COPY' });
  const manifest = join(other, 'manifest.json');
  const unsafe = JSON.parse(await readFile(manifest, 'utf8'));
  unsafe.artifacts[0].file = '../fixture.pdf';
  await writeFile(manifest, JSON.stringify(unsafe));
  await assert.rejects(recover(noDatabase, other, true), { code: 'INVALID_COPY' });
  console.log(
    'Isolated restore, rows, PDF hashes, interrupted writes, retention and corruption checks passed.',
  );
} finally {
  docker('stop', '--time', '3', container);
  await rm(root, { recursive: true, force: true });
}
