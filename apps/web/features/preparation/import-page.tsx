'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '../../lib/api';
import type { ImportRecord } from '../../lib/preparation';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field } from '../../components/ui';
import { FileFormat } from './file-format';
import { ImportPreview } from './import-preview';
import { useCatalog } from './queries';
import './preparation.css';

const maxFileBytes = 5 * 1024 * 1024;
interface Result {
  created: number;
  skipped: number;
}
function upload(file: File, partial = false) {
  const body = new FormData();
  body.append('partial', String(partial));
  body.append('file', file);
  return body;
}
export function ImportPage() {
  const { t } = useLocale();
  const refresh = useRefresh();
  const catalog = useCatalog();
  const [file, setFile] = useState<File | null>(null);
  const [records, setRecords] = useState<ImportRecord[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState<'checking' | 'importing' | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const run = async (step: 'checking' | 'importing', action: () => Promise<void>) => {
    setPending(step);
    setError(null);
    setResult(null);
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error : new Error('Request failed.'));
    }
    setPending(null);
  };
  const check = (chosen: File) =>
    run('checking', async () => {
      setFile(null);
      setRecords(null);
      if (chosen.size > maxFileBytes) throw new Error('File too large');
      // A copy: the browser cannot send a file that was edited after it was chosen.
      const copy = new File([await chosen.arrayBuffer()], chosen.name);
      setRecords(await api<ImportRecord[]>('preparation/questions/import/preview', upload(copy)));
      setFile(copy);
    });
  const save = (partial: boolean) =>
    run('importing', async () => {
      if (!file) return;
      setResult(await api<Result>('preparation/questions/import', upload(file, partial)));
      setFile(null);
      setRecords(null);
      void refresh();
    });
  return (
    <>
      <PageHeader
        title={t('Import and export')}
        subtitle={t('Move questions between files and your collection.')}
      />
      <section className="panel">
        <h2>{t('Import')}</h2>
        <p className="muted">
          {t('You will see what is inside the file first. Nothing is saved until you confirm.')}
        </p>
        <Field label={t('JSON file with questions, up to 5 MB and 2000 questions')}>
          <input
            type="file"
            accept=".json,application/json"
            disabled={!!pending}
            // Choosing the same file again after editing it must check it again.
            onClick={(event) => (event.currentTarget.value = '')}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) void check(chosen);
            }}
          />
        </Field>
        <ErrorNotice error={error} />
        {pending === 'checking' && <p role="status">{t('Checking the file…')}</p>}
        {result && (
          <p className="info-banner" role="status">
            {t('Questions imported: {created}. Left out: {skipped}.', { ...result })}{' '}
            <Link href="/preparation/questions?language=all">{t('Open questions')}</Link>
          </p>
        )}
        {file && records && (
          <ImportPreview records={records} pending={pending === 'importing'} onImport={save} />
        )}
      </section>
      <section className="panel">
        <h2>{t('Export')}</h2>
        <p className="muted">
          {t(
            'The file contains all your questions. A file with up to 2000 questions can be imported again. If you have more, export them in parts with the filters in the list of questions.',
          )}
        </p>
        <a className="button" href="/api/v1/preparation/questions/export" download>
          {t('Export all questions ↓')}
        </a>
      </section>
      <ErrorNotice error={catalog.error} />
      <FileFormat technologies={catalog.data?.technologies ?? []} />
    </>
  );
}
