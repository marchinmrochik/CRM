'use client';
import Link from 'next/link';
import type { AnalyticsReport } from '@jobhunt/analytics';
import { useLocale } from '../../../components/locale';
import { stageTitle } from './stage-titles';

export function CohortTable({ report }: { report: AnalyticsReport }) {
  const { t, date, label, known } = useLocale();
  return (
    <section className="panel">
      <h2>{t('Cohort applications')}</h2>
      <p className="muted">
        {t('Showing {shown} of {total}; aggregates use the full cohort.', {
          shown: report.applications.length,
          total: report.submitted,
        })}
      </p>
      <div
        className="table-scroll"
        role="region"
        aria-label={t('Cohort applications')}
        tabIndex={0}
      >
        <table className="analytics-table">
          <thead>
            <tr>
              {['Application', 'Submitted', 'Status', 'Observed stages', 'Submitted resume'].map(
                (h) => (
                  <th key={h} scope="col">
                    {t(h)}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {report.applications.map((app) => (
              <tr key={app.id}>
                <th scope="row">
                  <Link href={`/applications/${app.id}`}>{app.title}</Link>
                  <small>
                    {app.company} · {known(app.source)}
                  </small>
                </th>
                <td>{date(app.submittedAt ?? undefined)}</td>
                <td>{label(app.status)}</td>
                <td>
                  {Object.keys(app.evidence.milestones)
                    .map((k) => t(stageTitle[k as keyof typeof stageTitle]))
                    .join(' · ') || '—'}
                </td>
                <td>
                  {app.resumeVersionId ? (
                    <Link href={`/resume/versions/${app.resumeVersionId}`}>{app.resumeLabel}</Link>
                  ) : ['no-resume', 'not-recorded'].includes(app.resumeKey) ? (
                    t(app.resumeLabel)
                  ) : (
                    app.resumeLabel
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
