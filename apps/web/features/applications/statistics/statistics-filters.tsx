'use client';
import type { AnalyticsReport, CohortFilters } from '@jobhunt/analytics';
import { useLocale } from '../../../components/locale';
import { Field } from '../../../components/ui';
import { channelTitle } from '../channel';

export function StatisticsFilters({
  report,
  filters,
  onFilters,
  exportUrl,
}: {
  report: AnalyticsReport;
  filters: CohortFilters;
  onFilters: (value: CohortFilters) => void;
  exportUrl?: string;
}) {
  const { t, date, known } = useLocale();
  const change = (patch: CohortFilters) => onFilters({ ...filters, ...patch });
  return (
    <section className="panel analytics-filters">
      <div className="form-grid">
        <Field label={t('Submitted from (UTC)')}>
          <input
            type="date"
            value={filters.from ?? ''}
            onChange={(e) => change({ from: e.target.value })}
          />
        </Field>
        <Field label={t('Submitted through (UTC)')}>
          <input
            type="date"
            value={filters.to ?? ''}
            onChange={(e) => change({ to: e.target.value })}
          />
        </Field>
        <Field label={t('Captured source')}>
          <select value={filters.source ?? ''} onChange={(e) => change({ source: e.target.value })}>
            <option value="">{t('All sources')}</option>
            {report.dimensions.sources.map((source) => (
              <option key={source} value={source}>
                {known(source)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('How you reached them')}>
          <select
            value={filters.channel ?? ''}
            onChange={(e) => change({ channel: e.target.value })}
          >
            <option value="">{t('All channels')}</option>
            {report.dimensions.channels.map((channel) => (
              <option key={channel} value={channel}>
                {t(channelTitle(channel))}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Submitted resume')}>
          <select
            value={filters.resumeKey ?? ''}
            onChange={(e) => change({ resumeKey: e.target.value })}
          >
            <option value="">{t('All resumes')}</option>
            {report.dimensions.resumes.map((resume) => (
              <option key={resume.key} value={resume.key}>
                {['no-resume', 'not-recorded'].includes(resume.key)
                  ? t(resume.label)
                  : resume.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="analytics-actions">
        <button className="button" onClick={() => onFilters({})}>
          {t('Reset cohort')}
        </button>
        {exportUrl && (
          <a className="button" href={exportUrl} download>
            {t('Export analytics JSON')}
          </a>
        )}
        <span className="muted">{t('As of {date}', { date: date(report.asOf) })}</span>
      </div>
    </section>
  );
}
