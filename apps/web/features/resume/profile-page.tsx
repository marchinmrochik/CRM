'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Profile } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { ProfileEditor } from './profile-editor';
import './resume.css';

export function ProfilePage() {
  const { t } = useLocale();
  const query = useQuery({ queryKey: ['profile'], queryFn: () => api<Profile | null>('profile') });
  return (
    <>
      <PageHeader
        title={t('Profile')}
        subtitle={t('Your confirmed experience is the source of every resume.')}
      >
        {query.data?.content.facts.some((fact) => fact.approved) && (
          <Link className="button" href="/resume?create=true">
            {t('Create tailored resume')}
          </Link>
        )}
      </PageHeader>
      <ErrorNotice error={query.error} />
      {query.isPending && <p role="status">{t('Loading profile…')}</p>}
      {query.data !== undefined && (
        <ProfileEditor key={query.data?.revision ?? 0} profile={query.data} />
      )}
    </>
  );
}
