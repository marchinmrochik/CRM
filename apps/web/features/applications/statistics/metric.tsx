'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { AnalyticsReport } from '@jobhunt/analytics';
import { stageTitle } from './stage-titles';
import { Dialog } from '../../../components/ui';
import { useLocale } from '../../../components/locale';
import { formatPercent } from './format';

export const Members = createContext<AnalyticsReport['members']>([]);
export function Metric({
  title,
  ids,
  children,
}: {
  title: string;
  ids: string[];
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const members = useContext(Members);
  const [limit, setLimit] = useState(0);
  const selected = limit ? new Set(ids) : null;
  return (
    <>
      <button
        className="text-button"
        type="button"
        aria-label={title + ' · ' + ids.length}
        onClick={() => setLimit(50)}
      >
        {children ?? ids.length}
      </button>
      {selected && (
        <Dialog title={title} onClose={() => setLimit(0)}>
          <p>
            {t('Cohort applications')} · {ids.length}
          </p>
          {!ids.length && <p>{t('No matching applications.')}</p>}
          <ul>
            {members
              .filter((row) => selected.has(row.id))
              .slice(0, limit)
              .map((row) => (
                <li key={row.id}>
                  <Link href={'/applications/' + row.id}>
                    {row.company} · {row.title}
                  </Link>
                </li>
              ))}
          </ul>
          {limit < ids.length && (
            <button type="button" className="button" onClick={() => setLimit(limit + 50)}>
              {t('Show more applications')}
            </button>
          )}
        </Dialog>
      )}
    </>
  );
}
export function StageMetrics({
  group,
}: {
  group: Pick<AnalyticsReport, 'stages' | 'ids' | 'submitted'>;
}) {
  const { t } = useLocale();
  return (
    <>
      {group.stages.map((stage) => (
        <td key={stage.kind}>
          <Metric title={t(stageTitle[stage.kind])} ids={group.ids[stage.kind]}>
            {stage.count}
            {group.submitted >= 5 && ' · ' + formatPercent(stage.percent)}
          </Metric>
        </td>
      ))}
    </>
  );
}
