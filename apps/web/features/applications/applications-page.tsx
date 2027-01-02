'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api, stage, statuses, type Resume, type List } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { ApplicationBoard } from './application-board';
import { ApplicationTable } from './application-table';
import './applications.css';

interface Filters {
  q: string;
  status: string;
  page: number;
  view: string;
  source: string;
  resume: string;
  from: string;
  to: string;
  sort: string;
}
function readFilters(params: URLSearchParams): Filters {
  const status = params.get('status') ?? '';
  return {
    q: (params.get('q') ?? '').slice(0, 200),
    status: statuses.includes(status) ? status : '',
    view: params.get('view') === 'board' ? 'board' : 'list',
    source: params.get('source') ?? '',
    resume: params.get('resume') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    sort: params.get('sort') || 'newest',
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
}
function encode(next: Filters) {
  const query = new URLSearchParams();
  if (next.q) query.set('q', next.q);
  if (next.status) query.set('status', next.status);
  for (const key of ['source', 'resume', 'from', 'to'] as const)
    if (next[key]) query.set(key, next[key]);
  if (next.sort !== 'newest') query.set('sort', next.sort);
  if (next.view === 'board') query.set('view', 'board');
  if (next.page > 1) query.set('page', String(next.page));
  return query;
}
export function ApplicationsPage() {
  const { t, label, known } = useLocale();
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
    const query = encode(next);
    history.replaceState(null, '', query.size ? `?${query}` : location.pathname);
  };
  const { q, status, page, view, source, resume, from, to, sort } = filters;
  const board = view === 'board';
  const query = encode(filters).toString();
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<Resume[]>('resumes') });
  const applications = useQuery({
    queryKey: ['applications', query],
    queryFn: () => api<List>('applications?' + query),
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
              {label(stage(value))}
            </option>
          ))}
        </select>
        <button className="button" aria-pressed={!board} onClick={() => change({ view: 'list' })}>
          {t('List view')}
        </button>
        <button className="button" aria-pressed={board} onClick={() => change({ view: 'board' })}>
          {t('Board view')}
        </button>
        <a className="button" href="/api/v1/export/csv" download>
          {t('Export CSV ↓')}
        </a>
        <div className="application-filters">
          <label>
            {t('Source')}
            <select value={source} onChange={(e) => change({ source: e.target.value })}>
              <option value="">{t('All sources')}</option>
              {applications.data?.sources.map((key) => (
                <option value={key} key={key}>
                  {known(key)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Submitted resume')}
            <select value={resume} onChange={(e) => change({ resume: e.target.value })}>
              <option value="">{t('All resumes')}</option>
              <option value="none">{t('No resume')}</option>
              {resumes.data?.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.name}
                  {r.version ? ' · v' + r.version.number : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Submitted from (UTC)')}
            <input type="date" value={from} onChange={(e) => change({ from: e.target.value })} />
          </label>
          <label>
            {t('Submitted through (UTC)')}
            <input type="date" value={to} onChange={(e) => change({ to: e.target.value })} />
          </label>
          <label>
            {t('Sort by')}
            <select value={sort} onChange={(e) => change({ sort: e.target.value })}>
              <option value="newest">{t('Newest first')}</option>
              <option value="oldest">{t('Oldest first')}</option>
              <option value="submitted">{t('Recently submitted')}</option>
              <option value="company">{t('Company')}</option>
            </select>
          </label>
          <button
            className="text-button"
            onClick={() => change({ ...readFilters(new URLSearchParams()), view })}
          >
            {t('Reset filters')}
          </button>
        </div>
      </div>
      <ErrorNotice error={applications.error ?? resumes.error} />
      <section aria-busy={applications.isFetching} className={board ? '' : 'panel table-panel'}>
        {applications.isPending && (
          <p className="table-message" role="status">
            {t('Loading applications…')}
          </p>
        )}
        {applications.data &&
          !applications.error &&
          (board ? (
            <ApplicationBoard rows={applications.data.items} resumes={resumes.data ?? []} />
          ) : (
            <ApplicationTable data={applications.data.items} />
          ))}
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
