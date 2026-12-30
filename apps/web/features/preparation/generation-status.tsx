'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { levelNames, type QuestionJob } from '../../lib/preparation';
import { AiStateNote, useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';

type LatestJob = { job: QuestionJob | null };
const jobKey = ['question-job'];
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
export const isUnfinished = (job?: QuestionJob | null) =>
  !!job && ['running', 'pausing', 'paused'].includes(job.state);

/** The newest preparation of questions. Lists that show questions follow its progress. */
export function useQuestionJob() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: jobKey,
    queryFn: () => api<LatestJob>('preparation/generation'),
    refetchInterval: ({ state }) =>
      ['running', 'pausing'].includes(state.data?.job?.state ?? '') ? 2000 : false,
  });
  const job = query.data?.job;
  const progress = job && `${job.id} ${sum(job.topics.map((topic) => topic.created))}`;
  const last = useRef(progress);
  useEffect(() => {
    if (last.current && progress && last.current !== progress)
      for (const key of ['preparation-overview', 'questions', 'study-plan', 'catalog'])
        void client.invalidateQueries({ queryKey: [key] });
    last.current = progress;
  }, [client, progress]);
  return {
    job,
    loading: query.isPending,
    error: query.error,
    /** Sends a change and shows the state that the server returns. */
    send: async (path: string, body: unknown) => {
      const next = await api<LatestJob>(`preparation/generation${path}`, body);
      // An answer that is still on its way describes the state before this change.
      await client.cancelQueries({ queryKey: jobKey });
      client.setQueryData(jobKey, next);
    },
  };
}
export function GenerationStatus({
  job,
  send,
  name,
  drafts,
}: {
  job: QuestionJob;
  send: ReturnType<typeof useQuestionJob>['send'];
  name: (technologyId: string) => string;
  /** Drafts that wait for approval now. */
  drafts: number;
}) {
  const { t } = useLocale();
  const aiState = useAiState('questions.generate');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const created = sum(job.topics.map((topic) => topic.created));
  // A topic that ran out of new questions is complete with fewer of them.
  const total = sum(job.topics.map((topic) => (topic.finished ? topic.created : topic.target)));
  const unfinished = isUnfinished(job);
  const prepared = t('Prepared: {count} of {total}', { count: created, total });
  const button = (text: string, action: string, body: object = {}, primary = false) => (
    <button
      className={`button${primary ? ' primary' : ''}`}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        setError(null);
        try {
          await send(`/${job.id}/${action}`, body);
        } catch (error) {
          setError(error instanceof Error ? error : new Error(t('Request failed.')));
        }
        setPending(false);
      }}
    >
      {text}
    </button>
  );
  const texts = {
    running: [
      t('AI is preparing questions'),
      t('You can leave this page. New questions appear among your drafts.'),
    ],
    pausing: [t('Pausing…'), t('The questions in progress will be finished and saved.')],
    paused: [t('Preparation of questions is paused'), t('Everything prepared so far is saved.')],
    finished: [
      t('New questions: {count}', { count: created }),
      total < sum(job.topics.map((topic) => topic.target))
        ? t('Fewer than you asked for: AI found no more questions that you do not have yet.')
        : '',
    ],
    cancelled: [
      t('Preparation of questions was cancelled'),
      t('Questions prepared before that: {count}', { count: created }),
    ],
  }[job.state];
  return (
    <section className="panel next-step">
      <p className="eyebrow">{t('Questions with AI')}</p>
      <div role="status">
        <h2>{texts[0]}</h2>
        {texts[1] && <p>{texts[1]}</p>}
        {job.message && aiState === 'ready' && <p className="info-banner">{t(job.message)}</p>}
        {unfinished && (
          <AiStateNote
            state={aiState}
            manual={t('You can add questions by hand or import them from a file.')}
          />
        )}
      </div>
      {unfinished && (
        <>
          <progress className="study-progress" value={created} max={total} aria-label={prepared} />
          <p>
            <strong>{prepared}</strong>
          </p>
        </>
      )}
      <ul className="topic-list job-topics">
        {job.topics.map((topic) => (
          <li key={topic.technologyId}>
            <span>{name(topic.technologyId)}</span>
            <span className="badge">{levelNames[topic.level]}</span>
            <span className="topic-counts">
              <span>{t('{count} of {total}', { count: topic.created, total: topic.target })}</span>
              {topic.repeated > 0 && (
                <span>{t('Repeats left out: {count}', { count: topic.repeated })}</span>
              )}
            </span>
            {!!topic.subtopics.length && (
              <details className="topic-others">
                <summary>{t('What the questions cover')}</summary>
                <span lang={job.language}>{topic.subtopics.join(' · ')}</span>
              </details>
            )}
          </li>
        ))}
      </ul>
      <ErrorNotice error={error} />
      <div className="button-row">
        {job.state === 'paused' && button(t('Continue'), 'resume', {}, true)}
        {job.state === 'paused' &&
          job.fallback &&
          button(t('Try with {provider}', { provider: job.fallback.name }), 'resume', {
            fallback: job.fallback.id,
          })}
        {job.state === 'running' && button(t('Pause'), 'pause')}
        {unfinished && button(t('Cancel'), 'cancel')}
        {drafts > 0 && (
          <Link
            className={`button${unfinished ? '' : ' primary'}`}
            href="/preparation/questions?state=draft"
          >
            {t('Check drafts: {count}', { count: drafts })}
          </Link>
        )}
      </div>
    </section>
  );
}
