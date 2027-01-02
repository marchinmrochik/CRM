'use client';
import type { AnalyticsReport } from '@jobhunt/analytics';
import { useLocale } from '../../../components/locale';
import { Empty } from '../../../components/ui';
import { Metric } from './metric';
import { stageTitle } from './stage-titles';
import { formatDuration, formatPercent } from './format';

export function StatisticsReport({ report: r }: { report: AnalyticsReport }) {
  const { t, label } = useLocale();
  const ids = r.ids;
  const sample = ids.recruiter_response;
  if (!r.submitted)
    return (
      <Empty title={t('No submitted applications in this cohort')}>
        {t('Change the date filters or record a submission first.')}
      </Empty>
    );
  return (
    <>
      <p className="info-banner">
        {t(
          'Status history counts each application once per stage. Rejections count as answers, but not as positive replies. Skipped interviews are not inferred. Select a number to see the applications.',
        )}
      </p>
      <div className="stats-grid">
        {(
          [
            ['Submitted', ids.all],
            ['Unresolved', ids.unresolved],
            ['No recorded response', ids.unanswered],
            ['Historical offers', ids.offer],
          ] as const
        ).map(([name, list]) => (
          <div className="stat-card" key={name}>
            <span>{t(name)}</span>
            <Metric title={t(name)} ids={list}>
              <strong>{list.length}</strong>
            </Metric>
          </div>
        ))}
      </div>
      <section className="panel">
        <h2>{t('Observed conversion')}</h2>
        {r.submitted < 5 && (
          <p className="muted">
            {t('Small sample')} · {t('Counts only below five submissions.')}
          </p>
        )}
        <div className="stats-grid">
          {r.stages.map((stage) => {
            const title = t(stageTitle[stage.kind]);
            return (
              <div className="stat-card" key={stage.kind}>
                <span>{title}</span>
                <Metric title={title} ids={ids[stage.kind]}>
                  <strong>
                    {stage.count}
                    {r.submitted >= 5 && ' · ' + formatPercent(stage.percent)}
                  </strong>
                </Metric>
              </div>
            );
          })}
          <div className="stat-card">
            <span>{t('Median response')}</span>
            {sample.length ? (
              <Metric title={t('Median response')} ids={sample}>
                <strong>{formatDuration(t, r.responseTime.medianHours)}</strong>
                <small>n={sample.length}</small>
              </Metric>
            ) : (
              '—'
            )}
            {sample.length > 0 && sample.length < 5 && <small>{t('Small sample')}</small>}
          </div>
        </div>
        <p className="muted">
          {t('Unanswered applications do not enter response-time calculations.')}
        </p>
      </section>
      <div className="cards-grid">
        <section className="panel">
          <h2>{t('Applications by week')}</h2>
          <p className="muted">{t('Weeks with submissions, starting Monday (UTC).')}</p>
          {r.weekly.map((row) => (
            <div className="item-row" key={row.week}>
              <time dateTime={row.week}>{row.week}</time>
              <Metric title={t('Applications by week') + ' · ' + row.week} ids={row.ids} />
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>{t('Current outcomes')}</h2>
          {(['accepted', 'rejected', 'withdrawn', 'no_response', 'reopened'] as const).map((k) => {
            const name = k === 'reopened' ? t('Reopened applications') : label(k);
            return (
              <div className="item-row" key={k}>
                {name}
                <Metric title={name} ids={ids[k]} />
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}
