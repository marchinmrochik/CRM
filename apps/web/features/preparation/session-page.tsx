'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { AnswerResult, StudySession } from '../../lib/preparation';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty, ErrorNotice } from '../../components/ui';
import { QuestionCard } from './question-card';
import { useCatalog, useStudyPlan } from './queries';
import { StudyToday } from './study-today';
import './preparation.css';

const sessionKey = ['study-session'];
export function SessionPage() {
  const { t, locale, day } = useLocale();
  const client = useQueryClient();
  const catalog = useCatalog();
  // A question on the screen stays there until it is graded, so nothing reloads it by itself.
  const session = useQuery({
    queryKey: sessionKey,
    queryFn: () => api<StudySession>('preparation/session'),
    gcTime: 0,
    refetchOnReconnect: false,
  });
  const [last, setLast] = useState<AnswerResult | null>(null);
  const error = catalog.error ?? session.error;
  const { next, answered = 0, left = 0 } = session.data ?? {};
  const topic = catalog.data?.technologies.find((item) => item.id === next?.technologyId);
  return (
    <>
      <PageHeader
        title={t('Study session')}
        subtitle={
          next
            ? t('Question {number} of {total}', { number: answered + 1, total: answered + left })
            : undefined
        }
      />
      <ErrorNotice error={error} />
      {!error && !(catalog.data && session.data) && <p role="status">{t('Loading questions…')}</p>}
      <p className="session-status" role="status">
        {last &&
          (!last.recorded
            ? t('This answer was already recorded, so nothing changed.')
            : last.nextDate
              ? t('Recorded. Next repetition: {date}', { date: day(last.nextDate) })
              : t('Recorded. You will not need this question again before your date.'))}
      </p>
      {catalog.data && next && (
        <QuestionCard
          key={`${next.id}-${next.repetition}`}
          question={next}
          topic={topic?.names[locale] ?? ''}
          focus={!!last}
          onSkip={() => {
            setLast(null);
            void session.refetch();
          }}
          onAnswered={(result) => {
            setLast(result);
            client.setQueryData(sessionKey, result.session);
          }}
        />
      )}
      {session.data && !next && <SessionEnd />}
    </>
  );
}
function SessionEnd() {
  const { t } = useLocale();
  const study = useStudyPlan();
  return (
    <>
      <ErrorNotice error={study.error} />
      {study.data && !study.isFetching && study.data.plan && <StudyToday study={study.data} />}
      {study.data && !study.data.plan && (
        <section className="panel">
          <Empty title={t('There is no study plan yet')}>
            <Link href="/preparation/plan">{t('Make a plan')}</Link>
          </Empty>
        </section>
      )}
      <p>
        <Link href="/preparation">{t('Back to preparation')}</Link>
      </p>
    </>
  );
}
