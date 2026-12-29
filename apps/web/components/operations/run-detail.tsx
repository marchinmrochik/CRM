'use client';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { operationTitles, type Run } from '../../lib/operations';
import { useLocale } from '../locale';
import { ErrorNotice, Form } from '../ui';
import './operations.css';

export function RunDetail({
  id,
  versionHref,
}: {
  id: string;
  versionHref?: (id: string) => string;
}) {
  const { t, date } = useLocale();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['operation', id],
    queryFn: () => api<Run>(`operations/${id}`),
    refetchInterval: 2000,
  });
  const run = query.data;
  return (
    <section className="panel operation-detail" aria-live="polite">
      <ErrorNotice error={query.error} />
      {run ? (
        <>
          <div className="section-title">
            <h2>{t(operationTitles[run.kind] ?? run.kind)}</h2>
            <span className={`badge operation-${run.status}`}>{t(run.status)}</span>
          </div>
          <p>{t('Attempts: {count} / {max}', { count: run.attemptCount, max: run.maxAttempts })}</p>
          {run.status === 'retrying' && (
            <p className="muted">{t('Next attempt: {date}', { date: date(run.nextAttemptAt) })}</p>
          )}
          {run.errorCode && (
            <p className="operation-error">
              <strong>{run.errorCode}</strong> · {t(run.errorReason ?? '')}
            </p>
          )}
          {run.status === 'failed' && run.retryable && run.maxAttempts < 30 && (
            <Form
              submit={t('Retry task')}
              onSubmit={() => api(`operations/${id}/retry`, {})}
              onDone={() => void client.invalidateQueries({ queryKey: ['operation', id] })}
            />
          )}
          {run.output?.versionId && versionHref && (
            <Link className="button primary" href={versionHref(run.output.versionId)}>
              {t('View published version')}
            </Link>
          )}
          <h3>{t('Attempt history')}</h3>
          {!run.attempts?.length && (
            <p className="muted">{t('Waiting to start. The task is saved.')}</p>
          )}
          <div className="attempt-list">
            {run.attempts?.map((attempt) => (
              <article key={attempt.id} className="attempt-card">
                <div className="section-title">
                  <strong>{t('Attempt {number}', { number: attempt.number })}</strong>
                  <span className={`badge operation-${attempt.status}`}>{t(attempt.status)}</span>
                </div>
                <p className="muted">
                  {date(attempt.startedAt)} →{' '}
                  {attempt.finishedAt ? date(attempt.finishedAt) : t('In progress')}
                </p>
                <p className="muted">
                  {t(attempt.trigger)} ·{' '}
                  {t(attempt.requestedBy === 'system' ? 'System initiated' : 'Owner initiated')}
                </p>
                <small className="muted">
                  {t('Worker instance: {id}', { id: attempt.workerId })}
                </small>
                {attempt.errorCode && (
                  <p className="operation-error">
                    <strong>{attempt.errorCode}</strong> · {t(attempt.errorReason ?? '')}
                  </p>
                )}
                <small className="muted">
                  {t('Heartbeat: {date}', { date: date(attempt.heartbeatAt) })}
                </small>
              </article>
            ))}
          </div>
        </>
      ) : (
        !query.error && <p role="status">{t('Loading task…')}</p>
      )}
    </section>
  );
}
