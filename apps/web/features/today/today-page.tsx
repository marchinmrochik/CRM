'use client';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { useReminders } from '../applications/reminders';
import { FirstSteps } from './first-steps';
import { FocusPanel } from './focus-panel';
import { StudyBlock } from '../preparation/study-today';
import { BackupNotice } from '../settings/backup-settings';
import './today.css';

export function TodayPage() {
  const { t } = useLocale();
  const pending = useReminders();
  return (
    <>
      <PageHeader
        title={t('Today')}
        subtitle={t('Follow-ups, interviews and applications awaiting a reply.')}
      />
      <BackupNotice />
      <FocusPanel pending={pending.data} loading={pending.isPending} failure={pending.error} />
      <StudyBlock />
      <FirstSteps />
    </>
  );
}
