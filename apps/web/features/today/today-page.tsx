'use client';
import { useQuery } from '@tanstack/react-query';
import { api, type Overview } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { useReminders } from '../applications/reminders';
import { FeedNotice } from './feed-notice';
import { FirstSteps } from './first-steps';
import { FocusPanel } from './focus-panel';
import { StudyBlock } from '../preparation/study-today';
import { BackupNotice } from '../settings/backup-settings';
import './today.css';

export function TodayPage() {
  const { t } = useLocale();
  const pending = useReminders();
  const overview = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('overview') });
  return (
    <>
      <PageHeader
        title={t('Today')}
        subtitle={t('Follow-ups, interviews and applications awaiting a reply.')}
      />
      <BackupNotice />
      {/* Before the first application there is nothing to focus on, only where to start. */}
      {overview.data && !overview.data.groups.length ? (
        <FirstSteps start />
      ) : (
        <FocusPanel pending={pending.data} loading={pending.isPending} failure={pending.error} />
      )}
      <FeedNotice />
      <StudyBlock />
      {!!overview.data?.groups.length && <FirstSteps />}
    </>
  );
}
