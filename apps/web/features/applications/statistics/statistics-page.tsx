'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AnalyticsReport, CohortFilters } from '@jobhunt/analytics';
import { api } from '../../../lib/api';
import { useLocale } from '../../../components/locale';
import { PageHeader } from '../../../components/page-header';
import { ErrorNotice } from '../../../components/ui';
import { Members } from './metric';
import { CohortTable } from './cohort-table';
import { ComparisonTable } from './comparison-table';
import { StatisticsFilters } from './statistics-filters';
import { StatisticsReport } from './statistics-report';
import './statistics.css';

export function StatisticsPage() {
  const { t } = useLocale();
  const [filters, setFilters] = useState<CohortFilters>({});
  const [lastReport, setLastReport] = useState<AnalyticsReport | null>(null);
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const report = useQuery({
    queryKey: ['analytics', params.toString()],
    queryFn: () => api<AnalyticsReport>(`analytics?${params}`),
  });
  useEffect(() => {
    if (report.data) setLastReport(report.data);
  }, [report.data]);
  const displayed = report.data ?? lastReport;
  return (
    <>
      <PageHeader
        title={t('Statistics')}
        subtitle={t('Measure recorded outcomes, with the evidence behind every number.')}
      />
      <ErrorNotice error={report.error} />
      {displayed && !report.data && (
        <p className="muted" role="status">
          {t('Showing the last loaded cohort until valid filters finish loading.')}
        </p>
      )}
      {!displayed && report.isPending && <p role="status">{t('Loading statistics…')}</p>}
      {displayed && (
        <div className="analytics-workspace">
          <StatisticsFilters
            report={displayed}
            filters={filters}
            onFilters={setFilters}
            exportUrl={
              report.data && !report.isFetching ? `/api/v1/analytics/export?${params}` : undefined
            }
          />
          <Members.Provider value={displayed.members}>
            <StatisticsReport report={displayed} />
            <ComparisonTable
              groups={displayed.channels}
              title="Channel comparison"
              kind="channel"
              onSelect={(channel) => setFilters({ ...filters, channel })}
            />
            <ComparisonTable
              groups={displayed.sources}
              title="Source comparison"
              kind="source"
              onSelect={(source) => setFilters({ ...filters, source })}
            />
            <ComparisonTable
              groups={displayed.resumes}
              title="Resume comparison"
              kind="resumeKey"
              onSelect={(resumeKey) => setFilters({ ...filters, resumeKey })}
            />
          </Members.Provider>
          <CohortTable report={displayed} />
        </div>
      )}
    </>
  );
}
