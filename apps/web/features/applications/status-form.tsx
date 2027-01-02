'use client';
import { useState } from 'react';
import { api, iso, type Resume } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { Field, Form } from '../../components/ui';
import { fromZone } from '../../lib/zoned-time';
import { InterviewFields, type InterviewDraft } from './interview-time';

export interface StatusTarget {
  id: string;
  revision: number;
  nextStatuses: string[];
  closed: boolean;
  status: string;
  submittedAt?: string | null;
  resumeId?: string | null;
}
const now = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** Moves an application to another status. With `status` the choice is already made. */
export function StatusForm({
  application: a,
  status: chosen,
  resumes,
  submit,
  interview,
  onDone,
}: {
  application: StatusTarget;
  status?: string;
  resumes?: Resume[];
  submit: string;
  interview?: InterviewDraft;
  onDone: () => void;
}) {
  const { t, label } = useLocale();
  const [picked, setPicked] = useState('');
  const status = chosen ?? picked;
  const sending = !a.submittedAt && status === 'applied';
  return (
    <Form
      protectEdits
      submit={submit}
      onSubmit={(data) => {
        const resume = data.get('resume');
        return api(`applications/${a.id}/transition`, {
          revision: a.revision,
          status,
          reopen: data.has('reopen'),
          correct: data.has('correct'),
          ...(data.get('scheduledAt') && {
            interview: {
              type: data.get('type'),
              timezone: data.get('timezone'),
              scheduledAt: fromZone(String(data.get('scheduledAt')), String(data.get('timezone'))),
            },
          }),
          ...(data.get('occurredAt') && { occurredAt: iso(data.get('occurredAt')) }),
          ...(sending && {
            submittedAt: iso(data.get('submittedAt')),
            noResume: resume === 'none',
            ...(resume !== 'none' && { resumeId: resume }),
          }),
        });
      }}
      onDone={onDone}
    >
      {!chosen && (
        <>
          <Field label={t('New status')}>
            <select required value={picked} onChange={(event) => setPicked(event.target.value)}>
              <option value="">{t('Choose a status')}</option>
              {a.nextStatuses.map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </select>
          </Field>
          {!a.submittedAt && (
            <p className="muted">
              {t('The other statuses appear after you record that the application was sent.')}
            </p>
          )}
        </>
      )}
      {sending && (
        <>
          <Field label={t('Submission date (for Applied)')}>
            <input name="submittedAt" type="datetime-local" required defaultValue={now()} />
          </Field>
          <Field label={t('Resume actually sent')}>
            <select
              // The chosen document can be newer than the list that is shown first.
              key={String(resumes?.some((resume) => resume.id === a.resumeId))}
              name="resume"
              required
              defaultValue={a.resumeId ?? ''}
            >
              <option value="">{t('Select a resume')}</option>
              <option value="none">{t('No resume was used for this application')}</option>
              {resumes?.map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.name}
                  {resume.version && ` · v${resume.version.number}`}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      {status === 'interview' && (
        <>
          <p className="muted">
            {t('Add the date now if you know it. Reminders and preparation start from it.')}
          </p>
          <InterviewFields initial={interview} />
        </>
      )}
      {a.closed && (
        <label className="check">
          <input type="checkbox" name="reopen" required />
          {t('I confirm reopening this application')}
        </label>
      )}
      {!chosen && a.submittedAt && (
        <details className="more-fields">
          <summary>{t('Another date or a correction')}</summary>
          <Field label={t('Status date (defaults to now)')}>
            <input name="occurredAt" type="datetime-local" />
          </Field>
          {a.status !== 'applied' && (
            <label className="check">
              <input name="correct" type="checkbox" />
              {t('Correct the last status and exclude it from statistics')}
            </label>
          )}
        </details>
      )}
    </Form>
  );
}
