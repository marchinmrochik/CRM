'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api';
import type { Version } from '../../lib/resume';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { useSourceApplication } from './links';

type Target = { id: string; createdAt: string; revision: number; resumeId: string | null };
type Report = { present: string[]; missing: string[]; applications: Target[]; canCreate: boolean };

export function PdfReport({ version }: { version: Version }) {
  const { t, date } = useLocale();
  const application = useSourceApplication();
  const path = 'resume-versions/' + version.id;
  const client = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const query = useQuery({
    queryKey: ['pdf-report', version.id],
    queryFn: () => api<Report>(path + '/readability'),
    retry: false,
  });
  const report = query.data;
  async function attach(target?: Target) {
    if (
      target?.resumeId &&
      !(await ask({ text: t('Replace the PDF attached to this draft?'), action: t('Replace') }))
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>(
        path + '/attach',
        target ? { applicationId: target.id, revision: target.revision } : { create: true },
      );
      await Promise.all(
        ['application', 'applications', 'overview', 'vacancies', 'pdf-report'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
      router.push('/applications/' + id);
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
      setBusy(false);
      void query.refetch();
    }
  }
  return (
    <section className="panel pdf-report">
      <h2>{t('PDF readability')}</h2>
      {query.isPending && <p role="status">{t('Reading the saved PDF…')}</p>}
      <ErrorNotice error={error ?? query.error} />
      {query.isError && (
        <button type="button" className="button" onClick={() => void query.refetch()}>
          {t('Try again')}
        </button>
      )}
      {report && !query.isError && (
        <>
          <p className="info-banner">
            {t(
              'The saved PDF matches the approved name, contacts, dates, section order and wording.',
            )}
          </p>
          <div className="resume-version-grid">
            <div>
              <strong>{t('Vacancy terms found')}</strong>
              <p>{report.present.join(' · ') || '—'}</p>
            </div>
            <div>
              <strong>{t('Terms not found')}</strong>
              <p>{report.missing.join(' · ') || '—'}</p>
            </div>
          </div>
          <p className="muted">
            {t(
              'Exact terms from the vacancy, up to 60. This check cannot predict how a hiring system will rank a resume.',
            )}
          </p>
          {report.canCreate && (
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => void attach()}
            >
              {t('Create application draft with this PDF')}
            </button>
          )}
          {report.applications.map((target) => (
            <div key={target.id} className="button-row">
              <Link href={'/applications/' + target.id}>
                {t('Application draft')} · {date(target.createdAt)}
                {target.id === application ? ' · ' + t('Current application') : ''}
              </Link>
              {target.resumeId === version.artifactId ? (
                <strong>{t('PDF attached')}</strong>
              ) : (
                <button
                  className="button primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void attach(target)}
                >
                  {t('Attach this PDF')}
                </button>
              )}
            </div>
          ))}
          {(report.canCreate || report.applications.length > 0) && (
            <p className="muted">{t('Attaching a PDF does not submit the application.')}</p>
          )}
        </>
      )}
    </section>
  );
}
