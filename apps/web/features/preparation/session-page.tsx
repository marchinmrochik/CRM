'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  gradeNames,
  grades,
  levelNames,
  type AnswerResult,
  type Grade,
  type StudyQuestion,
  type StudySession,
} from '../../lib/preparation';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty, ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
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
function QuestionCard({
  question,
  topic,
  focus,
  onAnswered,
}: {
  question: StudyQuestion;
  topic: string;
  /** Moves the reader to the question when it replaces the previous one. */
  focus: boolean;
  onAnswered: (result: AnswerResult) => void;
}) {
  const { t } = useLocale();
  const [answer, setAnswer] = useState('');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const points = useRef<HTMLHeadingElement>(null);
  useUnsavedChanges(!!answer.trim());
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (open) points.current?.focus();
  }, [open]);
  const grade = async (value: Grade) => {
    setPending(true);
    setError(null);
    try {
      onAnswered(
        await api<AnswerResult>('preparation/session/answers', {
          questionId: question.id,
          version: question.version,
          repetition: question.repetition,
          answer,
          grade: value,
        }),
      );
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
      setPending(false);
    }
  };
  return (
    <section className="panel study-question">
      <p className="question-meta">
        <span className="badge">{question.repetition ? t('Repetition') : t('New question')}</span>
        <span>{topic}</span>
        <span>{levelNames[question.level]}</span>
      </p>
      <h2 ref={title} tabIndex={-1} lang={question.language}>
        {question.wording}
      </h2>
      <Field label={t('Your answer (optional)')}>
        <textarea
          rows={5}
          maxLength={10000}
          value={answer}
          disabled={pending}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </Field>
      <p className="hint">{t('Write it here, or answer aloud or in your head.')}</p>
      {!open ? (
        <button className="button primary" onClick={() => setOpen(true)}>
          {t('Show key points')}
        </button>
      ) : (
        <>
          <h3 ref={points} tabIndex={-1}>
            {t('Key points')}
          </h3>
          <ul lang={question.language}>
            {question.keyPoints.map((point, index) => (
              <li key={index}>{point}</li>
            ))}
          </ul>
          {question.sourceUrl && (
            <p>
              <a href={question.sourceUrl} target="_blank" rel="noreferrer">
                {t('Open source')}
              </a>
            </p>
          )}
          <ErrorNotice error={error} />
          <div className="grades" role="group" aria-label={t('How well did you know it?')}>
            <h3 aria-hidden="true">{t('How well did you know it?')}</h3>
            {grades.map((value) => (
              <button
                key={value}
                className="button"
                disabled={pending}
                onClick={() => void grade(value)}
              >
                {t(gradeNames[value])}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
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
