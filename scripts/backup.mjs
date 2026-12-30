import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { projectDatabase } from './backup-postgres.mjs';
import { backupFailure, createBackup, destination, recover } from './backup-store.mjs';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const mode = process.argv[2];
function localFolder(folder) {
  if (
    process.platform !== 'win32' ||
    typeof folder !== 'string' ||
    !/^[a-zA-Z]:[\\/][^:<>"|?*\p{Cc}]*$/u.test(folder)
  )
    return false;
  const drive = folder[0].toUpperCase();
  // Check the drive type before opening a path on a mapped share.
  const type = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `[IO.DriveInfo]::new('${drive}').DriveType.ToString()`,
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();
  return type === 'Fixed' || type === 'Removable';
}
async function main() {
  if (
    !['create', 'daily', 'verify', 'restore'].includes(mode) ||
    (['verify', 'restore'].includes(mode) && !process.argv[3])
  )
    throw new Error('Missing command or folder');
  const settings = parse(await readFile(join(root, '.env')));
  const database = settings.POSTGRES_DB;
  const storage = settings.STORAGE_PATH
    ? resolve(root, 'apps/api', settings.STORAGE_PATH)
    : join(root, 'storage/resumes');
  let folder = join(root, 'backups'),
    keep,
    series;
  if (mode === 'daily') {
    let text = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
    const options = JSON.parse(text);
    if (!localFolder(options.folder)) throw Object.assign(new Error(), { code: 'UNSAFE_FOLDER' });
    if (
      database === 'jobhunt_e2e' ||
      options.database !== database ||
      (settings.DATABASE_HOST ?? '127.0.0.1') !== '127.0.0.1' ||
      options.storage !== storage
    )
      throw new Error('Wrong database or storage');
    keep = options.keep;
    if (!Number.isInteger(keep) || keep < 1 || keep > 365) throw new Error('Invalid retention');
    folder = await destination(options.folder, root);
    series = createHash('sha256')
      .update(JSON.stringify([root, database]))
      .digest('hex');
  }
  const db = await projectDatabase(root, settings.POSTGRES_USER, database);
  if (mode === 'create' || mode === 'daily') {
    const output = await createBackup(db, { folder, storage, keep, series });
    if (mode === 'create')
      console.log(`Backup created in backups/${basename(output)}. Verify before relying on it.`);
    return;
  }
  const result = await recover(db, resolve(root, process.argv[3]), mode === 'restore');
  console.log(`Verified ${result.count} referenced PDF files in an isolated database.`);
  if (result.legacy)
    console.log('This older schema has no artifact table. Only file hashes were checked.');
  if (mode === 'restore')
    console.log(
      `Recovered database ${result.target} and sibling folder ${basename(result.output)}. Live settings are unchanged.`,
    );
}
try {
  await main();
} catch (error) {
  const code = backupFailure(error);
  if (mode === 'daily') console.log(code);
  else
    console.error(
      `${code}. Check the local database and backup folder. Usage: node scripts/backup.mjs create | verify <folder> | restore <folder>`,
    );
  process.exitCode = 1;
}
