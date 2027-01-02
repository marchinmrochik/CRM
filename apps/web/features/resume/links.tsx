'use client';
import { useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { isRecordId } from '../../lib/record-id';
import { useLocale } from '../../components/locale';
import { applicationHref } from '../applications/links';

/** The application the owner came from stays in the address while they work on its resume. */
export function useSourceApplication() {
  const id = useSearchParams().get('application');
  return id && isRecordId(id) ? id : null;
}
export function useResumeHref() {
  const application = useSourceApplication();
  return useCallback(
    (page = '') =>
      `/resume${page && `/${page}`}${application ? `?application=${application}` : ''}`,
    [application],
  );
}
export function ReturnToApplication() {
  const { t } = useLocale();
  const application = useSourceApplication();
  return application ? (
    <Link href={applicationHref(application, 'documents')}>{t('Back to application')}</Link>
  ) : null;
}
