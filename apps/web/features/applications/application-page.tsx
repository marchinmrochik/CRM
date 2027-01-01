'use client';
import { CoverLetter } from './cover-letter';
import { Reminders } from './reminders';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { DeleteRecord, ActivityControls } from './record-controls';
import { api, ApiError, iso, type Application, type Resume } from '../../lib/api';
import { fromZone } from '../../lib/zoned-time';
import { InterviewTime } from './interview-time';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageTitle } from '../../components/page-header';
import { Badge, ErrorNotice, Field, Form } from '../../components/ui';
import { ApplicationDetails } from './application-details';
import { StatusForm } from './status-form';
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
          className={a.submittedAt ? 'button' : 'button primary'}
          href={`/resume?create=true&vacancy=${a.vacancy.id}&application=${id}`}
        >
          {t('Create tailored resume')}
        </Link>
      </header>
      <div className="detail-grid">
        <div className="stack">
          {a.status === 'applied' && <Reminders id={id} />}
          <section className="panel">
            <h2>{t('Update application')}</h2>
            <p>{t('Status now: {status}', { status: label(a.status) })}</p>
            <StatusForm
              key={a.revision}
              application={{ ...a, resumeId: a.resume?.id }}
              resumes={resumes.data}
              submit={t('Update status')}
              onDone={() => void refresh()}
            />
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
            <AddForm key={a.actions.length} title={t('New action')}>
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
            </AddForm>
          </section>
          <section className="panel" id="interviews">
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
                  <AddForm title={t('Record the result')}>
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
                  </AddForm>
                )}
              </div>
            ))}
            <AddForm key={a.interviews.length} title={t('New interview')}>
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
            </AddForm>
          </section>
          <ApplicationDetails application={a} />
          <CoverLetter application={a} />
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
      <DeleteRecord kind="applications" record={a} />
    </>
  );
}
/** Keeps the page short: the fields appear when something is added. */
function AddForm({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="add-form">
      <summary className="button">
        <Plus size={15} aria-hidden="true" />
        {title}
      </summary>
      {children}
    </details>
  );
}
