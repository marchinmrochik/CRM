'use client';
import type { AnalyticsReport } from '@jobhunt/analytics';
import { useLocale } from '../../../components/locale';
import { Empty } from '../../../components/ui';
import { milestoneTitles } from '../milestones';
import { formatDuration, formatPercent } from './format';

export function StatisticsReport({ report }: { report: AnalyticsReport }) {
  const { t } = useLocale();
  return (
    <>
      <div className="info-banner">
        {t(
          'Submission cohort. Drafts are excluded. Missing responses are not rejections; later stages do not fill missing earlier evidence.',
        )}
      </div>
      <div className="stats-grid">
        {[
          { name: 'Submitted', count: report.submitted },
          { name: 'Unresolved', count: report.unresolved },
          { name: 'No recorded response', count: report.noRecordedResponse },
          {
            name: 'Historical offers',
            count: report.stages.find((s) => s.kind === 'offer')!.count,
          },
        ].map((s) => (
          <div className="stat-card" key={s.name}>
            <span>{t(s.name)}</span>
            <strong>{s.count}</strong>
          </div>
        ))}
      </div>
      {!report.submitted && (
        <Empty title={t('No submitted applications in this cohort')}>
          {t('Change the date filters or record a submission first.')}
        </Empty>
      )}
      <section className="panel">
        <h2>{t('Observed conversion')}</h2>
        <div
          className="table-scroll"
          role="region"
          aria-label={t('Observed conversion')}
          tabIndex={0}
        >
          <table className="analytics-table">
            <caption>
              {t(
                'Each stage counts an application once. Conditional conversion requires evidence for both adjacent stages.',
              )}
            </caption>
            <thead>
              <tr>
                {[
                  'Milestone',
                  'Of submitted cohort',
                  'From previous stage',
                  'Missing earlier evidence',
                ].map((h) => (
                  <th key={h} scope="col">
                    {t(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{t('Application submitted')}</th>
                <td>
                  {report.submitted}/{report.submitted} ·{' '}
                  {formatPercent(report.submitted ? 100 : null)}
                </td>
                <td>—</td>
                <td>—</td>
              </tr>
              {report.stages.map((stage) => (
                <tr key={stage.kind}>
                  <th scope="row">{t(milestoneTitles[stage.kind])}</th>
                  <td>
                    <span className="analytics-bar" aria-hidden="true">
                      <span style={{ width: `${stage.percent ?? 0}%` }} />
                    </span>
                    {stage.count}/{stage.denominator} · {formatPercent(stage.percent)}
                  </td>
                  <td>
                    {stage.transition.count}/{stage.transition.denominator} ·{' '}
                    {formatPercent(stage.transition.percent)}
                  </td>
                  <td>{stage.missingEarlierEvidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="cards-grid">
        <section className="panel">
          <h2>{t('Response timing')}</h2>
          <p>
            {t('Median: {duration}', {
              duration: formatDuration(t, report.responseTime.medianHours),
            })}
          </p>
          <p>
            {t('90th percentile: {duration}', {
              duration: formatDuration(t, report.responseTime.p90Hours),
            })}
          </p>
          <p className="muted">
            {t('Recorded response sample: {count}', { count: report.responseTime.sample })}
          </p>
          <p>{t('Unanswered applications do not enter response-time calculations.')}</p>
        </section>
        <section className="panel">
          <h2>{t('Current outcomes')}</h2>
          <p>
            {t('Accepted')}: {report.accepted} · {t('Rejected')}: {report.rejected} ·{' '}
            {t('Withdrawn')}: {report.withdrawn}
          </p>
          <p>
            {t('Reopened applications')}: {report.reopened}
          </p>
          <p>
            {t(
              'Unresolved age: ≤7 days {week}, 8–30 days {month}, over 30 days {older}',
              report.unresolvedAge,
            )}
          </p>
          <p className="muted">
            {t('Invalid or out-of-range evidence excluded: {count}', {
              count: report.evidenceIssues,
            })}
          </p>
        </section>
      </div>
    </>
  );
}
