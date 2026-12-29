'use client';
import type { AnalyticsReport } from '@jobhunt/analytics';
import { useLocale } from '../../../components/locale';
import { formatDuration, formatPercent } from './format';

export function ComparisonTable({
  groups,
  title,
  kind,
  onSelect,
}: {
  groups: AnalyticsReport['sources'];
  title: string;
  kind: 'source' | 'resumeKey';
  onSelect: (key: string) => void;
}) {
  const { t } = useLocale();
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
                    {['no-resume', 'not-recorded'].includes(group.key) ||
                    (kind === 'source' && group.key === 'Manual')
                      ? t(group.label)
                      : group.label}
                  </button>
                  {group.smallSample && (
                    <small className="analytics-caution">{t('Small sample')}</small>
                  )}
                </th>
                <td>{group.submitted}</td>
                {['recruiter_response', 'interview', 'offer'].map((k) => {
                  const stage = group.stages.find((s) => s.kind === k)!;
                  return (
                    <td key={k}>
                      {stage.count}/{group.submitted} · {formatPercent(stage.percent)}
                    </td>
                  );
                })}
                <td>{group.unresolved}</td>
                <td>
                  {formatDuration(t, group.responseTime.medianHours)}{' '}
                  <small>n={group.responseTime.sample}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
