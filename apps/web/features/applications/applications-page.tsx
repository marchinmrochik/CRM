'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api, statuses, type List } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { ApplicationTable } from './application-table';
import './applications.css';

interface Filters {
  q: string;
  status: string;
  page: number;
}
function readFilters(params: URLSearchParams): Filters {
  const status = params.get('status') ?? '';
  return {
    q: (params.get('q') ?? '').slice(0, 200),
    status: statuses.includes(status) ? status : '',
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
}
export function ApplicationsPage() {
  const { t, label } = useLocale();
  const params = useSearchParams();
  const fromAddress = useMemo(() => readFilters(new URLSearchParams(params)), [params]);
  const [filters, setFilters] = useState(fromAddress);
  const toolbar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // While the owner types, the address follows the field and not the other way round.
    if (!toolbar.current?.contains(document.activeElement)) setFilters(fromAddress);
  }, [fromAddress]);
  const change = (patch: Partial<Filters>) => {
    const next = { ...filters, page: 1, ...patch };
    setFilters(next);
    const query = new URLSearchParams();
    if (next.q) query.set('q', next.q);
    if (next.status) query.set('status', next.status);
    if (next.page > 1) query.set('page', String(next.page));
    history.replaceState(null, '', query.size ? `?${query}` : location.pathname);
  };
  const { q, status, page } = filters;
  const applications = useQuery({
    queryKey: ['applications', q, status, page],
    queryFn: () =>
      api<List>(`applications?q=${encodeURIComponent(q)}&status=${status}&page=${page}`),
    placeholderData: keepPreviousData,
  });
  const total = applications.data?.total ?? 0;
  return (
    <>
      <PageHeader
        title={t('Applications')}
        subtitle={t('Every application. Every conversation. One place.')}
      />
      <div className="toolbar" ref={toolbar}>
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input
            aria-label={t('Search applications')}
            placeholder={t('Search company or role…')}
            maxLength={200}
            value={q}
            onChange={(event) => change({ q: event.target.value })}
          />
        </label>
        <select
          aria-label={t('Filter status')}
          value={status}
          onChange={(event) => change({ status: event.target.value })}
        >
          <option value="">{t('All statuses')}</option>
          {statuses.map((value) => (
            <option value={value} key={value}>
              {label(value)}
            </option>
          ))}
        </select>
        <a className="button" href="/api/v1/export/csv" download>
          {t('Export CSV ↓')}
        </a>
      </div>
      <ErrorNotice error={applications.error} />
      <section className="panel table-panel">
        {applications.isPending && (
          <p className="table-message" role="status">
            {t('Loading applications…')}
          </p>
        )}
        {applications.data && <ApplicationTable data={applications.data.items} />}
      </section>
      {applications.data && (
        <div className="pagination">
          <span>{t('{count} applications · Page {page}', { count: total, page })}</span>
          <button
            className="button"
            disabled={page <= 1}
            onClick={() => change({ page: page - 1 })}
          >
            {t('Previous')}
          </button>
          <button
            className="button"
            disabled={page * applications.data.pageSize >= total}
            onClick={() => change({ page: page + 1 })}
          >
            {t('Next')}
          </button>
        </div>
      )}
    </>
  );
}
