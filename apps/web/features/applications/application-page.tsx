'use client';
import { CoverLetter } from './cover-letter';
import { Reminders } from './reminders';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { DeleteRecord, ActivityControls } from './record-controls';
import { api, ApiError, iso, statuses, type Application, type Resume } from '../../lib/api';
import { fromZone } from '../../lib/zoned-time';
import { InterviewTime } from './interview-time';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageTitle } from '../../components/page-header';
import { Badge, ErrorNotice, Field, Form } from '../../components/ui';
import { ApplicationDetails } from './application-details';
import './applications.css';

export function ApplicationPage({ id }: { id: string }) {
  const { t } = useLocale();
  const query = useQuery({
    queryKey: ['application', id],
    queryFn: () => api<Application>(`applications/${id}`),
  });
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <NotFound
        title={t('Application not found')}
        href="/applications"
        action={t('Back to applications')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  return (
    <>
      <Link href="/applications">{t('← All applications')}</Link>
      <ErrorNotice error={query.error} />
      {query.data ? (
        <ApplicationDetail application={query.data} />
      ) : (
        <>
          <PageTitle title={t('Applications')} />
          {query.isPending ? (
            <p role="status">{t('Loading application…')}</p>
          ) : (
            <button className="button" onClick={() => void query.refetch()}>
              {t('Try again')}
            </button>
          )}
        </>
      )}
    </>
  );
}
function ApplicationDetail({ application: a }: { application: Application }) {
  const { t, label, date, event: translateEvent } = useLocale();
  const refresh = useRefresh();
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<Resume[]>('resumes') });
  const id = a.id;
  return (
    <>
      <PageTitle title={`${a.vacancySnapshot.title} – ${a.vacancySnapshot.company}`} />
      <header className="detail-heading">
        <div>
          <p className="eyebrow">{a.vacancySnapshot.company}</p>
          <h1>{a.vacancySnapshot.title}</h1>
          <p>
            {t('Created {created} · Submitted {submitted}', {
              created: date(a.createdAt),
              submitted: date(a.submittedAt),
            })}
          </p>
        </div>
        <Badge value={a.status} />
        <Link
          className="button primary"
          href={`/resume?create=true&vacancy=${a.vacancy.id}&application=${id}`}
        >
          {t('Create tailored resume')}
        </Link>
      </header>
      <div className="detail-grid">
        <div className="stack">
          {a.status === 'applied' && <Reminders id={id} />} <ApplicationDetails application={a} />
          <CoverLetter application={a} />
          <DeleteRecord kind="applications" record={a} />
          <section className="panel">
            <h2>{t('Update application')}</h2>
            <Form
              key={a.revision}
              submit={t('Update status')}
              onSubmit={(data) =>
                api(`applications/${id}/transition`, {
                  status: data.get('status'),
                  revision: a.revision,
                  occurredAt: data.get('occurredAt') ? iso(data.get('occurredAt')) : undefined,
                  reopen: data.get('reopen') === 'on',
                  correct: data.get('correct') === 'on',
                  ...(!a.submittedAt && data.get('status') === 'applied'
                    ? {
                        submittedAt: iso(data.get('submittedAt')),
                        resumeId: data.get('resumeId') || undefined,
                        noResume: data.get('noResume') === 'on',
                      }
                    : {}),
                })
              }
              onDone={() => void refresh()}
            >
              <Field label={t('New status')}>
                <select name="status" defaultValue={a.status}>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </Field>
              {!a.submittedAt && (
                <>
                  <Field label={t('Submission date (for Applied)')}>
                    <input
                      name="submittedAt"
                      type="datetime-local"
                      defaultValue={new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                        .toISOString()
                        .slice(0, 16)}
                    />
                  </Field>
                  <Field label={t('Resume actually sent')}>
                    <select
                      key={resumes.data ? 'loaded' : 'loading'}
                      name="resumeId"
                      defaultValue={a.resume?.id ?? ''}
                    >
                      <option value="">{t('Select a resume')}</option>
                      {resumes.data?.map((r) => (
                        <option value={r.id} key={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <label className="check">
                    <input type="checkbox" name="noResume" />
                    {t('No resume was used for this application')}
                  </label>
                </>
              )}
              {a.submittedAt && (
                <Field label={t('Status date (defaults to now)')}>
                  <input name="occurredAt" type="datetime-local" />
                </Field>
              )}
              {a.submittedAt && a.status !== 'applied' && (
                <label className="check">
                  <input name="correct" type="checkbox" />
                  {t('Correct the last status and exclude it from statistics')}
                </label>
              )}
              {['accepted', 'rejected', 'no_response', 'withdrawn'].includes(a.status) && (
                <label className="check">
                  <input name="reopen" type="checkbox" />
                  {t('I confirm reopening this application')}
                </label>
              )}
            </Form>
          </section>
          <section className="panel">
            <h2>{t(a.submittedAt ? 'Submitted document' : 'Application draft PDF')}</h2>
            {a.resume?.version && (
              <p>
                <Link href={`/resume/versions/${a.resume.version.id}`}>
                  {t('Published version {number}', { number: a.resume.version.number })}
                </Link>
              </p>
            )}
            {a.resume ? (
              <a className="document" href={`/api/v1/resumes/${a.resume.id}/download`} download>
                {a.resume.name} ↓
              </a>
            ) : (
              <p className="muted">
                {a.noResume
                  ? t('Submitted without a resume.')
                  : t(
                      'No document pinned. Upload a PDF in Resume, then select it when marking Applied.',
                    )}
              </p>
            )}
          </section>
          <section className="panel">
            <h2>{t('Next actions')}</h2>
            {a.actions.map((action) => (
              <div className="item-row" key={action.id}>
                <div>
                  <strong>{action.title}</strong>
                  <ActivityControls application={a} entry={{ kind: 'action', item: action }} />
                  <small
                    className={
                      !action.completedAt && new Date(action.dueAt) < new Date() ? 'overdue' : ''
                    }
                  >
                    {date(action.dueAt)}
                    {action.completedAt ? t(' · Completed') : ''}
                  </small>
                </div>
                {!action.completedAt && (
                  <Form
                    submit={t('Complete')}
                    onSubmit={() =>
                      api(`applications/${id}/actions/${action.id}/complete`, {
                        revision: a.revision,
                      })
                    }
                    onDone={() => void refresh()}
                  >
                    <span />
                  </Form>
                )}
              </div>
            ))}
            <Form
              submit={t('Add next action')}
              onSubmit={(data) =>
                api(`applications/${id}/actions`, {
                  title: data.get('title'),
                  dueAt: iso(data.get('dueAt')),
                })
              }
              onDone={() => void refresh()}
            >
              <Field label={t('Action')}>
                <input
                  name="title"
                  required
                  placeholder={t('Follow up with recruiter')}
                  maxLength={300}
                />
              </Field>
              <Field label={t('Due date')}>
                <input name="dueAt" type="datetime-local" required />
              </Field>
            </Form>
          </section>
          <section className="panel">
            <h2>{t('Interviews')}</h2>
            <div className="button-row">
              <Link className="button" href={`/applications/${id}/prepare`}>
                {t('Before the interview')}
              </Link>
              <Link className="button" href={`/applications/${id}/debrief`}>
                {t('After the interview')}
              </Link>
            </div>
            {a.interviews.map((interview) => (
              <div className="interview" key={interview.id}>
                <div className="item-row">
                  <strong>{t('{type} interview', { type: label(interview.type) })}</strong>
                  <Badge value={interview.status} />
                </div>
                <p>
                  <InterviewTime at={interview.scheduledAt} timezone={interview.timezone} />
                </p>
                {interview.outcome && <p>{interview.outcome}</p>}
                <ActivityControls application={a} entry={{ kind: 'interview', item: interview }} />
                {interview.status === 'scheduled' && (
                  <Form
                    submit={t('Save outcome')}
                    onSubmit={(data) =>
                      api(
                        `applications/${id}/interviews/${interview.id}`,
                        {
                          revision: a.revision,
                          status: data.get('status'),
                          outcome: data.get('outcome'),
                        },
                        'PATCH',
                      )
                    }
                    onDone={() => void refresh()}
                  >
                    <div className="form-row">
                      <Field label={t('Result')}>
                        <select name="status">
                          <option value="completed">{t('Completed')}</option>
                          <option value="cancelled">{t('Cancelled')}</option>
                        </select>
                      </Field>
                      <Field label={t('Outcome')}>
                        <input name="outcome" placeholder={t('Feedback or result')} />
                      </Field>
                    </div>
                  </Form>
                )}
              </div>
            ))}
            <Form
              submit={t('Schedule interview')}
              onSubmit={(data) =>
                api(`applications/${id}/interviews`, {
                  type: data.get('type'),
                  scheduledAt: fromZone(
                    String(data.get('scheduledAt')),
                    String(data.get('timezone')),
                  ),
                  timezone: data.get('timezone'),
                })
              }
              onDone={() => void refresh()}
            >
              <div className="form-row">
                <Field label={t('Interview type')}>
                  <select name="type">
                    <option value="recruiter">{t('Recruiter')}</option>
                    <option value="technical">{t('Technical')}</option>
                    <option value="final">{t('Final')}</option>
                    <option value="other">{t('Other')}</option>
                  </select>
                </Field>
                <Field label={t('Timezone')}>
                  <input
                    name="timezone"
                    defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone}
                    required
                  />
                </Field>
              </div>
              <Field label={t('Scheduled date')}>
                <input name="scheduledAt" type="datetime-local" required />
              </Field>
              <p className="muted">{t('The time is on the clock of this time zone.')}</p>
            </Form>
          </section>
        </div>
        <div className="stack">
          <section className="panel">
            <h2>{t('Activity timeline')}</h2>
            <ol className="timeline">
              {a.events.map((event) => (
                <li key={event.id}>
                  <strong>{translateEvent(event)}</strong>
                  {!!event.metadata?.corrects && <small>{t('Status correction')}</small>}
                  {event.type === 'milestone_voided' && (
                    <p>{String(event.metadata.reason ?? '')}</p>
                  )}
                  <small>{date(event.occurredAt)}</small>
                  {event.occurredAt !== event.recordedAt && (
                    <small>{t('Recorded {date}', { date: date(event.recordedAt) })}</small>
                  )}
                </li>
              ))}
            </ol>
          </section>
          <section className="panel">
            <h2>{t('Notes')}</h2>
            {a.notes.map((note) => (
              <div key={note.id} className="note">
                <p>{note.content}</p>
                <small>{date(note.createdAt)}</small>
                <ActivityControls application={a} entry={{ kind: 'note', item: note }} />
              </div>
            ))}
            <Form
              protectEdits
              submit={t('Add note')}
              onSubmit={(data) => api(`applications/${id}/notes`, { content: data.get('content') })}
              onDone={() => void refresh()}
            >
              <Field label={t('Note')}>
                <textarea
                  name="content"
                  required
                  placeholder={t('Capture feedback, context, or a conversation…')}
                  maxLength={10000}
                />
              </Field>
            </Form>
          </section>
          <section className="panel">
            <h2>{t('Original vacancy snapshot')}</h2>
            <p className="muted">{t('Captured when this application was created.')}</p>
            <p className="description">{a.vacancySnapshot.description}</p>
            {a.vacancySnapshot.url && (
              <a href={a.vacancySnapshot.url} target="_blank" rel="noreferrer">
                {t('Open original listing ↗')}
              </a>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
