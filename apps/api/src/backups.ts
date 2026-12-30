import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { childEnvironment } from './ai/child-environment';
import { settings, storagePath, testRun } from './config';
import { OperationError } from './operation-error';
import type { OperationRun } from './generated/prisma/client';
import type { OperationsService } from './operations.service';
import type { SettingsService } from './settings.service';

const kind = 'backup.daily';
const day = (date: Date) => date.toISOString().slice(0, 10);
const errors: Record<string, string> = {
  BACKUP_FULL: 'The backup disk is full. Free space and save the settings again.',
  BACKUP_FOLDER: 'Check that the backup folder exists on a writable local drive outside Git.',
  BACKUP_INVALID: 'Backup verification failed. Keep your previous copies and check the PDF files.',
  BACKUP_FAILED: 'Backup failed. Check the local database and backup folder.',
};
export async function backupStatus(
  ownerId: string,
  preferences: SettingsService,
  operations: OperationsService,
  now = new Date(),
) {
  const config = await preferences.get(ownerId, 'application.backups');
  const where = { ownerId, kind, input: { path: ['version'], equals: config.version } };
  const [latest, success] = await Promise.all([
    operations.db.operationRun.findFirst({
      where,
      orderBy: { createdAt: 'desc' },
      select: { status: true, errorCode: true, createdAt: true },
    }),
    operations.db.operationRun.findFirst({
      where: { ...where, status: 'succeeded' },
      orderBy: { completedAt: 'desc' },
      select: { completedAt: true },
    }),
  ]);
  const last = success?.completedAt ?? null;
  const active = !!latest && ['queued', 'running', 'retrying'].includes(latest.status);
  const stale = !!last && now.getTime() - last.getTime() > 36 * 3600000;
  const stalled = active && latest && now.getTime() - latest.createdAt.getTime() > 20 * 60000;
  const failure =
    latest?.status === 'failed' ? (errors[latest.errorCode ?? ''] ?? errors.BACKUP_FAILED) : null;
  const warning = !config.valid
    ? 'Check your backup settings.'
    : !config.value.enabled
      ? null
      : (failure ??
        (stale
          ? 'The last backup is over 36 hours old.'
          : stalled
            ? 'Backup is delayed. Check the worker.'
            : !last && !active
              ? 'No verified backup yet.'
              : null));
  return { enabled: config.value.enabled, active, last, warning };
}
export async function scheduleBackup(
  ownerId: string,
  preferences: SettingsService,
  operations: OperationsService,
  now = new Date(),
) {
  const { value, version } = await preferences.get(ownerId, 'application.backups');
  if (!value.enabled) return;
  const latest = await operations.latest(ownerId, kind, null);
  if (latest && ['queued', 'running', 'retrying'].includes(latest.status)) return;
  if (
    latest &&
    (latest.input as { version?: number })?.version === version &&
    day(latest.completedAt ?? latest.createdAt) === day(now)
  )
    return;
  await operations.create(ownerId, kind, null, `daily-${version}-${day(now)}`, { version });
}
export async function runBackup(
  run: OperationRun,
  preferences: SettingsService,
  signal: AbortSignal,
) {
  const current = await preferences.get(run.ownerId, 'application.backups');
  if (
    testRun ||
    process.platform !== 'win32' ||
    settings.DATABASE_HOST !== '127.0.0.1' ||
    !current.value.enabled ||
    current.version !== (run.input as { version?: number })?.version
  )
    throw new OperationError('BACKUP_INACTIVE', 'Check your backup settings.');
  const input = { ...current.value, database: settings.POSTGRES_DB, storage: resolve(storagePath) };
  await new Promise<void>((accept, reject) => {
    const child = execFile(
      process.execPath,
      [resolve(__dirname, '../../../scripts/backup.mjs'), 'daily'],
      {
        env: childEnvironment(),
        signal,
        windowsHide: true,
        timeout: 15 * 60000,
        maxBuffer: 4096,
        encoding: 'utf8',
      },
      (error, text) => {
        if (!error) return accept();
        const name = text.trim();
        const code = Object.hasOwn(errors, name) ? name : 'BACKUP_FAILED';
        reject(new OperationError(code, errors[code]));
      },
    );
    child.stdin?.on('error', () =>
      reject(new OperationError('BACKUP_FAILED', errors.BACKUP_FAILED)),
    );
    child.stdin?.end(JSON.stringify(input));
  });
}
