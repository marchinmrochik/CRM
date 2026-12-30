import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, constants } from 'node:fs';
import {
  mkdir,
  readFile,
  writeFile,
  readdir,
  copyFile,
  lstat,
  realpath,
  rename,
  unlink,
  rmdir,
} from 'node:fs/promises';
import { resolve, join, relative, dirname, sep, isAbsolute, parse } from 'node:path';

const pdf = /^[a-zA-Z0-9-]+\.pdf$/;
const timestamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const issue = (code) => Object.assign(new Error(code), { code });
const check = (ok) => {
  if (!ok) throw issue('INVALID_COPY');
};
const files = async (folder) => readdir(folder, { withFileTypes: true });
async function hash(path) {
  check((await lstat(path)).isFile());
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}
async function plainDirectory(path) {
  check((await lstat(path)).isDirectory() && relative(await realpath(path), path) === '');
}
async function ensureDirectory(folder) {
  try {
    await mkdir(folder, { mode: 0o700 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  await plainDirectory(folder);
}
// Only existing local folders outside all Git worktrees are eligible for rotation.
export async function destination(folder, root) {
  if (!isAbsolute(folder) || /^[\\/]{2}/.test(folder) || folder.split(/[\\/]/).includes('..'))
    throw issue('UNSAFE_FOLDER');
  const path = resolve(folder);
  const rel = relative(root, path);
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) throw issue('UNSAFE_FOLDER');
  for (let part = parse(path).root; ;) {
    const info = await lstat(part);
    if (!info.isDirectory() || info.isSymbolicLink()) throw issue('UNSAFE_FOLDER');
    try {
      await lstat(join(part, '.git'));
      throw issue('UNSAFE_FOLDER');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    if (part === path) break;
    part = join(part, relative(part, path).split(sep)[0]);
  }
  await plainDirectory(path);
  const owned = join(path, 'JobHunt-CRM');
  if (relative(owned, root) === '') throw issue('UNSAFE_FOLDER');
  await ensureDirectory(owned);
  try {
    await lstat(join(owned, '.git'));
    throw issue('UNSAFE_FOLDER');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  return owned;
}
async function readManifest(folder) {
  await plainDirectory(folder);
  const file = join(folder, 'manifest.json');
  check((await lstat(file)).isFile());
  const m = JSON.parse(await readFile(file, 'utf8'));
  check([1, 2].includes(m.version) && Array.isArray(m.artifacts));
  await plainDirectory(join(folder, 'resumes'));
  const names = new Set();
  for (const row of m.artifacts) {
    check(typeof row.file === 'string' && pdf.test(row.file) && !names.has(row.file));
    names.add(row.file);
  }
  check((await files(join(folder, 'resumes'))).every((f) => f.isFile() && names.has(f.name)));
  check(
    (await files(folder)).every((f) =>
      ['manifest.json', 'database.dump', 'resumes'].includes(f.name),
    ),
  );
  return m;
}
async function verifyFiles(folder) {
  const m = await readManifest(folder);
  check((await hash(join(folder, 'database.dump'))) === m.dumpChecksum);
  for (const row of m.artifacts)
    check((await hash(join(folder, 'resumes', row.file))) === row.checksum);
  return m;
}
export async function recover(db, folder, keep = false) {
  // Check every byte before sending anything to PostgreSQL. Only trust owner-created dumps.
  const m = await verifyFiles(folder);
  const id = randomUUID().replaceAll('-', '');
  const target = 'jobhunt_restore_' + id;
  const output = join(dirname(folder), 'recovered-' + id);
  let retain = false;
  await db.sql('postgres', `CREATE DATABASE "${target}"`);
  try {
    await db.restore(target, join(folder, 'database.dump'));
    const rows = await db.references(target);
    check(rows !== null || m.legacy === true);
    const expected = new Map(m.artifacts.map((row) => [row.file, row.checksum]));
    for (const row of rows ?? [])
      check(expected.has(row.file) && expected.get(row.file) === row.checksum);
    if (keep) {
      await mkdir(output, { mode: 0o700 });
      for (const row of m.artifacts) {
        const copy = join(output, row.file);
        await copyFile(join(folder, 'resumes', row.file), copy, constants.COPYFILE_EXCL);
        check((await hash(copy)) === row.checksum);
      }
      retain = true;
    }
    return { target, output, count: rows?.length ?? 0, legacy: rows === null };
  } finally {
    if (!retain) await db.sql('postgres', `DROP DATABASE "${target}"`);
  }
}
async function rotate(folder, series, keep, current) {
  const candidates = [];
  for (const item of await files(folder)) {
    if (
      !item.isDirectory() ||
      !/^daily-[0-9TZ-]{24}-[a-f0-9-]{36}$/.test(item.name) ||
      item.name === current
    )
      continue;
    const path = join(folder, item.name);
    try {
      const m = await verifyFiles(path);
      if (m.version === 2 && m.series === series && m.name === item.name)
        candidates.push(item.name);
    } catch {
      /* Leave incomplete or unrecognized folders alone. */
    }
  }
  for (const name of candidates
    .sort()
    .reverse()
    .slice(keep - 1)) {
    const path = join(folder, name);
    let m;
    try {
      m = await verifyFiles(path);
    } catch {
      continue;
    }
    if (m.series !== series || m.name !== name) continue;
    // Never recursively remove a directory containing unknown files.
    for (const row of m.artifacts) await unlink(join(path, 'resumes', row.file));
    await rmdir(join(path, 'resumes'));
    await unlink(join(path, 'database.dump'));
    await unlink(join(path, 'manifest.json'));
    await rmdir(path);
  }
}
export async function createBackup(db, { folder, storage, keep, series }) {
  const daily = keep !== undefined;
  if (daily) check(Number.isInteger(keep) && keep >= 1 && keep <= 365 && !!series);
  await ensureDirectory(folder);
  const id = randomUUID();
  const name = (daily ? 'daily-' : '') + timestamp() + '-' + id;
  const stage = join(folder, '.partial-' + id);
  const final = join(folder, name);
  await mkdir(stage, { mode: 0o700 });
  const dump = join(stage, 'database.dump');
  await db.dump(dump);
  const resumes = join(stage, 'resumes');
  await mkdir(resumes, { mode: 0o700 });
  let entries = [];
  try {
    await plainDirectory(storage);
    entries = await files(storage);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const artifacts = [];
  for (const entry of entries) {
    if (!entry.name.endsWith('.pdf')) continue;
    check(pdf.test(entry.name) && entry.isFile());
    const file = entry.name;
    const copy = join(resumes, file);
    await copyFile(join(storage, file), copy, constants.COPYFILE_EXCL);
    artifacts.push({ file, checksum: await hash(copy) });
  }
  const legacy = !daily && !(await db.hasArtifacts(db.database));
  const manifest = {
    version: 2,
    createdAt: new Date().toISOString(),
    database: db.database,
    name,
    series,
    legacy,
    dumpChecksum: await hash(dump),
    artifacts,
  };
  await writeFile(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
  if (daily) await recover(db, stage);
  else await verifyFiles(stage);
  await rename(stage, final);
  if (daily) await rotate(folder, series, keep, name);
  return final;
}
export function backupFailure(error) {
  switch (error?.code) {
    case 'ENOSPC':
    case 'EDQUOT':
      return 'BACKUP_FULL';
    case 'ENOENT':
    case 'ENOTDIR':
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
    case 'ENODEV':
    case 'UNSAFE_FOLDER':
      return 'BACKUP_FOLDER';
    case 'INVALID_COPY':
      return 'BACKUP_INVALID';
    default:
      return 'BACKUP_FAILED';
  }
}
