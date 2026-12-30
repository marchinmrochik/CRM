'use client';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { BackupSettings } from './backup-settings';
import './settings.css';

export function DataPage() {
  const { t } = useLocale();
  return (
    <>
      <PageHeader title={t('Data')} subtitle={t('Your data. Your search.')} />
      <BackupSettings />
      <section className="panel settings-panel">
        <h2>{t('Export')}</h2>
        <p className="muted">
          {t('CSV is a table of your applications for Excel. JSON contains all saved records.')}
        </p>
        <div className="button-row">
          <a className="button" href="/api/v1/export/csv" download>
            {t('Export CSV ↓')}
          </a>
          <a className="button" href="/api/v1/export/json" download>
            {t('Export JSON ↓')}
          </a>
        </div>
      </section>
      <section className="panel settings-panel">
        <h2>{t('Backup')}</h2>
        <p className="muted">
          {t(
            'A backup contains all records and resume files. Run this command in PowerShell in the project folder, and keep a copy outside this computer.',
          )}
        </p>
        <code>node scripts/backup.mjs create</code>
      </section>
      <section className="panel settings-panel">
        <h2>{t('Delete everything')}</h2>
        <p className="muted">
          {t(
            'Published resumes cannot be deleted one by one, so nobody changes what you sent. To erase all records, run this command in PowerShell in the project folder and confirm it. Then delete the folder storage\\resumes and old backups yourself.',
          )}
        </p>
        <code>./scripts/db.ps1 reset</code>
      </section>
    </>
  );
}
