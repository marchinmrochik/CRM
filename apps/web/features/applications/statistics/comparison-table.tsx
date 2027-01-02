'use client';
import type { AnalyticsReport } from '@jobhunt/analytics';
import { useLocale } from '../../../components/locale';
import { Metric, StageMetrics } from './metric';
import { formatDuration } from './format';
import { channelTitle } from '../channel';

export function ComparisonTable({
  groups,
  title,
  kind,
  onSelect,
}: {
  groups: AnalyticsReport['sources'];
  title: string;
  kind: 'source' | 'channel' | 'resumeKey';
  onSelect: (key: string) => void;
}) {
  const { t, known } = useLocale();
  return (
    <section className="panel">
      <h2>{t(title)}</h2>
      <div className="table-scroll" role="region" aria-label={t(title)} tabIndex={0}>
        <table className="analytics-table">
          <caption className="muted">
            {t(
              'Observed outcomes; differences do not prove causation. Small sample means fewer than five submissions.',
            )}
          </caption>
          <thead>
            <tr>
              {[
                'Group',
                'Submitted',
                'Responses',
                'Positive replies',
                'Interviews',
                'Offers',
                'Unresolved',
                'Median response',
              ].map((h) => (
                <th key={h} scope="col">
                  {t(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.key}>
                <th scope="row">
                  <button className="text-button" onClick={() => onSelect(group.key)}>
                    {kind === 'channel'
                      ? t(channelTitle(group.key))
                      : ['no-resume', 'not-recorded'].includes(group.key)
                        ? t(group.label)
                        : known(group.label)}
                  </button>
                  {group.smallSample && (
                    <small className="analytics-caution">{t('Small sample')}</small>
                  )}
                </th>
                <td>
                  <Metric title={t('Submitted')} ids={group.ids.all} />
                </td>
                <StageMetrics group={group} />
                <td>
                  <Metric title={t('Unresolved')} ids={group.ids.unresolved} />
                </td>
                <td>
                  {group.responseTime.sample ? (
                    <Metric title={t('Median response')} ids={group.ids.recruiter_response}>
                      {formatDuration(t, group.responseTime.medianHours)} · n=
                      {group.responseTime.sample}
                    </Metric>
                  ) : (
                    '—'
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
