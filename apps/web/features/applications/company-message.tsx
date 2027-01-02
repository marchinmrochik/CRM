'use client';
import { useState } from 'react';
import { api, iso, type Application } from '../../lib/api';
import { dayAfter } from '../../lib/preparation';
import { fromZone } from '../../lib/zoned-time';
import { useRefresh } from '../../components/actions';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { InterviewFields, type InterviewDraft } from './interview-time';
import { StatusForm } from './status-form';

interface Reading {
  status: { value: string; quote: string } | null;
  interview: {
    type: string;
    date: string;
    time: string | null;
    timezone: string | null;
    quote: string;
  } | null;
  action: { title: string; date: string | null; quote: string } | null;
}

/** A pasted letter: AI finds what changes, and the owner applies each change. */
export function CompanyMessage({ application: a }: { application: Application }) {
  const { t, locale } = useLocale();
  const refresh = useRefresh();
  const [text, setText] = useState('');
  const [reading, setReading] = useState<Reading | null>(null);
  const [noted, setNoted] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const ai = useAiTask<Reading>('message.read', a.id, {
    onFinish: (run) => setReading(run.status === 'succeeded' ? run.result : null),
  });
  const busy = ai.pending || isActiveRun(ai.run);
  const keep = async () => {
    setError(null);
    try {
      await api(`applications/${a.id}/notes`, { content: text.trim() });
      setNoted(true);
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
  };
  return (
    <section className="panel company-message">
      <h2>{t('The company has written')}</h2>
      <Field label={t('Text of the letter')}>
        <textarea
          rows={4}
          maxLength={10000}
          value={text}
          placeholder={t('Paste the letter to change the status, the date and the next step.')}
          onChange={(event) => {
            setText(event.target.value);
            setNoted(false);
          }}
        />
      </Field>
      <div className="button-row">
        {ai.state === 'ready' && (
          <button
            type="button"
            className="button"
            disabled={busy || !text.trim()}
            onClick={() => {
              setReading(null);
              void ai.start(`applications/${a.id}/message/read`, {
                text,
                today: dayAfter(0),
                language: locale,
                consent: true,
              });
            }}
          >
            {t('Read with AI')}
          </button>
        )}
        <button
          type="button"
          className="button"
          disabled={!text.trim() || noted}
          onClick={() => void keep()}
        >
          {t('Keep as a note')}
        </button>
      </div>
      {noted && <p role="status">{t('The letter is saved in the notes.')}</p>}
      <ErrorNotice error={error} />
      {ai.state === 'ready' && (
        <p className="muted">
          {t(
            'The text goes to the chosen AI without addresses, phones and links. Nothing changes until you confirm it.',
          )}
        </p>
      )}
      {(busy || ai.run?.status !== 'succeeded') && (
        <AiTaskStatus ai={ai} manual={t('Change the status by hand.')} />
      )}
      {reading && <Proposals key={a.id} application={a} reading={reading} />}
    </section>
  );
}
function Proposals({
  application: a,
  reading: { status, interview, action },
}: {
  application: Application;
  reading: Reading;
}) {
  const { t, label } = useLocale();
  const refresh = useRefresh();
  const [done, setDone] = useState<readonly string[]>([]);
  const finish = (part: string) => {
    setDone((parts) => [...parts, part]);
    void refresh();
  };
  const draft: InterviewDraft | undefined = interview
    ? {
        type: interview.type,
        timezone: interview.timezone ?? undefined,
        scheduledAt: interview.time ? `${interview.date}T${interview.time}` : undefined,
      }
    : undefined;
  const next = status && status.value !== a.status && a.nextStatuses.includes(status.value);
  // A new status "Interview" already takes the date with it.
  const separately = interview && !(next && status.value === 'interview');
  if (!done.length && !next && !separately && !action)
    return <p role="status">{t('The letter changes nothing here. Keep it as a note.')}</p>;
  return (
    <div role="group" aria-label={t('Suggested by the letter')}>
      {next && !done.includes('status') && (
        <section className="letter-change">
          <h3>{t('New status: {status}', { status: label(status.value) })}</h3>
          <Quote text={status.quote} />
          {interview && status.value === 'interview' && <Quote text={interview.quote} />}
          <StatusForm
            application={{ ...a, resumeId: a.resume?.id }}
            status={status.value}
            interview={draft}
            submit={t('Change the status')}
            onDone={() => {
              if (status.value === 'interview') setDone((parts) => [...parts, 'interview']);
              finish('status');
            }}
          />
        </section>
      )}
      {separately && !done.includes('interview') && (
        <section className="letter-change">
          <h3>{label('interview')}</h3>
          <Quote text={interview.quote} />
          <Form
            submit={t('Schedule interview')}
            onSubmit={(data) =>
              api(`applications/${a.id}/interviews`, {
                type: data.get('type'),
                scheduledAt: fromZone(
                  String(data.get('scheduledAt')),
                  String(data.get('timezone')),
                ),
                timezone: data.get('timezone'),
              })
            }
            onDone={() => finish('interview')}
          >
            <InterviewFields required initial={draft} />
          </Form>
        </section>
      )}
      {action && !done.includes('action') && (
        <section className="letter-change">
          <h3>{t('Next step')}</h3>
          <Quote text={action.quote} />
          <Form
            submit={t('Add next action')}
            onSubmit={(data) =>
              api(`applications/${a.id}/actions`, {
                title: data.get('title'),
                dueAt: iso(data.get('dueAt')),
              })
            }
            onDone={() => finish('action')}
          >
            <Field label={t('Action')}>
              <input name="title" required maxLength={300} defaultValue={action.title} />
            </Field>
            <Field label={t('Due date')}>
              <input
                name="dueAt"
                type="datetime-local"
                required
                defaultValue={`${action.date ?? dayAfter(1)}T10:00`}
              />
            </Field>
          </Form>
        </section>
      )}
      {!!done.length && <p role="status">{t('Saved.')}</p>}
    </div>
  );
}
const Quote = ({ text }: { text: string }) => <blockquote>{text}</blockquote>;
