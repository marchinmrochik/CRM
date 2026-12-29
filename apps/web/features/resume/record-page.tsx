'use client';
import Link from 'next/link';
import type { UseQueryResult } from '@tanstack/react-query';
import { ApiError } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageTitle } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { ReturnToApplication, useResumeHref } from './links';
import './resume.css';

/** Loading, error and not-found states shared by an opened draft and an opened version. */
export function RecordPage<T>({
  query,
  loading,
  missing,
  children,
}: {
  query: UseQueryResult<T>;
  loading: string;
  missing: string;
  children: (data: T) => React.ReactNode;
}) {
  const { t } = useLocale();
  const resumeHref = useResumeHref();
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <NotFound title={missing} href={resumeHref()} action={t('Back to resumes')}>
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  return (
    <>
      <div className="back-links">
        <Link href={resumeHref()}>{t('← Resume library')}</Link>
        <ReturnToApplication />
      </div>
      <ErrorNotice error={query.error} />
      {query.data ? (
        children(query.data)
      ) : (
        <>
          <PageTitle title={t('Resume')} />
          {query.isPending ? (
            <p role="status">{loading}</p>
          ) : (
            <button className="button" onClick={() => void query.refetch()}>
              {t('Try again')}
            </button>
          )}
        </>
      )}
    </>
  );
}
