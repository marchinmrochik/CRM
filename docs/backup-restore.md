# Backup and restore

## Daily copies

In Settings → Data choose an existing private Windows folder outside Git, set the retention count (1–365, default 7) and confirm daily backups. Use a local fixed or removable drive. Keep the folder outside sync services and shared folders. Copies contain private records, sessions, AI inputs and results, and PDFs in plain form. Protect the drive and keep another offline copy. Protect credentials and ignored local documents separately.

The Windows worker checks once a minute while running. The first run after enabling or saving starts a new series of checks. It schedules one copy per UTC day for the current settings version and catches up once when the app starts. Saving starts a new check even after a failure. Disabling stops future scheduling. Let any running copy finish before disconnecting the drive.

Settings shows the last verified copy for the current settings. Today and Settings report failures, missing first copies, jobs delayed over 20 minutes and copies older than 36 hours. Check System activity for attempts. For a full or missing drive, free space or reconnect the drive and save the settings again.

Each copy has a PostgreSQL custom dump, immutable PDFs and a checksum manifest. The worker restores into a fresh temporary database and checks the referenced PDFs before renaming the staging folder under `JobHunt-CRM`. It then rotates matching automatic copies for this checkout and database. Manual copies are separate. An interrupted run can leave a `.partial-*` folder. Do not rely on it for recovery. Review incomplete folders manually with the worker stopped. The database dump can include the active operation and the PDF directory can include later unreferenced artifacts.

## Manual commands

Run these commands from the project folder with its local PostgreSQL service running. Use the actual directory from the create command or the full path to a completed daily copy.

```powershell
node scripts/backup.mjs create
node scripts/backup.mjs verify "backups/<directory>"
node scripts/backup.mjs restore "backups/<directory>"
```

- `create` writes a manual copy to the Git-ignored `backups/` directory. Run `verify` before relying on it.
- `verify` checks every file against the manifest, restores the dump, checks stored PDF references and removes its temporary database. An older schema without an artifact table supports file checks only.
- `restore` runs the same checks and retains a new `jobhunt_restore_<id>` database and a new sibling `recovered-<id>` PDF folder. It leaves the app configuration, active database and original files intact.

Use only trusted copies you created. Checksums detect accidental damage. Anyone able to change the dump and manifest can change both checksums and SQL. The commands require disk space for the restored database and administrative access inside the matching local PostgreSQL container.

## Recover real data

1. Stop API, web and worker with `./scripts/app.ps1 stop`. Keep the database running and preserve a separate copy of the damaged state.
2. Use `restore` and inspect counts, timelines, PDFs and pending operations before starting any worker. Redis only transports work and is excluded from backups.
3. Review a separate configuration for the recovered database and artifact directory. Preserve the originals. Review backup settings and invalidate restored sessions before reopening access.
4. Restore drills use `--no-owner --no-acl`. Reapply runtime grants and protected-table restrictions with `node scripts/runtime-role.mjs` against the reviewed configuration before restarting the API and worker. Database dumps do not reconstruct service passwords.
5. Check readiness, sign-in, saved applications and PDF downloads after switching. Never delete a volume as a recovery step.
