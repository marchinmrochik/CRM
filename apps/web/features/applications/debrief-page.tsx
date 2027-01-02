'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Application } from '../../lib/api';
import { interviewOutcomes, type Asked, type Debrief } from '../../lib/interview-help';
import { dayAfter } from '../../lib/preparation';
import { useAction } from '../../components/actions';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { AskedQuestion } from './asked-question';
import '../preparation/preparation.css';
import './applications.css';
import './interview-help.css';
import { applicationHref } from './links';

export function DebriefPage({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const key = ['debrief', id];
  const application = useQuery({
    queryKey: ['application', id],
    queryFn: () => api<Application>(`applications/${id}`),
  });
  const query = useQuery({
    queryKey: key,
    queryFn: () => api<Debrief>(`applications/${id}/asked`),
  });
  const ai = useAiTask('interview.debrief', id, {
    onFinish: () => void client.invalidateQueries({ queryKey: key }),
  });
  const error = application.error ?? query.error;
  if (error instanceof ApiError && error.status === 404)
    return (
      <NotFound
        title={t('Application not found')}
        href="/applications"
        action={t('Back to applications')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  const show = (next: Debrief) => client.setQueryData(key, next);
  const vacancy = application.data?.vacancySnapshot;
  const items = query.data?.items ?? [];
  const reviewed = items.length > 0 && items.every((item) => item.review);
  return (
    <div className="debrief">
      <p>
        <Link href={applicationHref(id, 'interviews')}>{t('← Back to the application')}</Link>
      </p>
      <PageHeader
        title={t('After the interview')}
        subtitle={vacancy && `${vacancy.title} · ${vacancy.company}`}
      />
      <ErrorNotice error={error} />
      {!error && !(application.data && query.data) && (
        <p role="status">{t('Loading application…')}</p>
      )}
      {application.data && query.data && (
        <>
          <Entry id={id} onAdded={show} />
          {!!items.length && (
            <section className="panel">
              <h2>{t('Review')}</h2>
              {query.data.summary && items.some((item) => item.review) && (
                <p lang={locale}>{query.data.summary}</p>
              )}
              {ai.state && (
                <AiTaskStatus
                  ai={ai}
                  manual={t('You can add questions to your bank with your own key points.')}
                />
              )}
              {ai.state === 'ready' && !reviewed && !isActiveRun(ai.run) && (
                <button
                  className="button"
                  disabled={ai.pending}
                  onClick={() =>
                    void ai.start(`applications/${id}/asked/review`, { explainIn: locale })
                  }
                >
                  {t('Review with AI')}
                </button>
              )}
            </section>
          )}
          <ol className="asked">
            {items.map((item: Asked) => (
              <AskedQuestion
                // Another review or a changed text starts the forms again.
                key={`${item.id}-${item.question}-${item.answer}-${!!item.review}`}
                applicationId={id}
                item={item}
                level={query.data.level}
                onChange={show}
              />
            ))}
          </ol>
          <NextStep application={application.data} />
        </>
      )}
    </div>
  );
}
/** Enter moves on, Ctrl+Enter saves, and the cursor returns for the next question. */
function Entry({ id, onAdded }: { id: string; onAdded: (next: Debrief) => void }) {
  const { t } = useLocale();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [added, setAdded] = useState(0);
  const first = useRef<HTMLInputElement>(null);
  const second = useRef<HTMLTextAreaElement>(null);
  useUnsavedChanges(!!(question + answer).trim());
  const add = async () => {
    if (!question.trim() || pending) return;
    setPending(true);
    setError(null);
    try {
      onAdded(await api<Debrief>(`applications/${id}/asked`, { items: [{ question, answer }] }));
      setQuestion('');
      setAnswer('');
      setAdded(added + 1);
      first.current?.focus();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  return (
    <section className="panel">
      <h2>{t('What did they ask?')}</h2>
      <p className="muted">
        {t(
          'Write it down while you remember. Enter goes to the answer, Ctrl+Enter saves the question.',
        )}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            void add();
          } else if (event.target === first.current) {
            event.preventDefault();
            second.current?.focus();
          }
        }}
      >
        <Field label={t('Question')}>
          <input
            ref={first}
            maxLength={1000}
            required
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </Field>
        <Field label={t('What I answered (optional)')}>
          <textarea
            ref={second}
            rows={3}
            maxLength={10000}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
        </Field>
        <button className="button primary" disabled={pending || !question.trim()}>
          {t('Save question')}
        </button>
      </form>
      <ErrorNotice error={error} />
      <p role="status">{added > 0 && t('Saved questions: {count}', { count: added })}</p>
    </section>
  );
}
/** Only offers: nothing changes until the owner presses a button. */
function NextStep({ application }: { application: Application }) {
  const { t, label } = useLocale();
  const { error, run } = useAction();
  const [title, setTitle] = useState(t('Ask about the result of the interview'));
  const [day, setDay] = useState(dayAfter(3));
  const [planned, setPlanned] = useState(false);
  const statuses = interviewOutcomes[application.status] ?? [];
  return (
    <section className="panel">
      <h2>{t('Next step')}</h2>
      <p>{t('Status now: {status}', { status: label(application.status) })}</p>
      <ErrorNotice error={error} />
      {!!statuses.length && (
        <div className="button-row">
          {statuses.map((status) => (
            <button
              key={status}
              className="button"
              onClick={async () => {
                const text = t('Change the status to “{status}”?', { status: label(status) });
                if (await ask({ text, action: t('Change status') }))
                  void run(() =>
                    api(`applications/${application.id}/transition`, {
                      status,
                      revision: application.revision,
                    }),
                  );
              }}
            >
              {t('Set status: {status}', { status: label(status) })}
            </button>
          ))}
        </div>
      )}
      <div className="form-row">
        <Field label={t('Follow-up')}>
          <input maxLength={300} value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label={t('Date')}>
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </Field>
      </div>
      <button
        className="button"
        disabled={planned || !title.trim() || !day}
        onClick={() =>
          void run(async () => {
            await api(`applications/${application.id}/actions`, {
              title,
              dueAt: new Date(`${day}T10:00`).toISOString(),
            });
            setPlanned(true);
          })
        }
      >
        {t('Plan the follow-up')}
      </button>
      <p role="status">{planned && t('Added to the next actions of the application.')}</p>
    </section>
  );
}
