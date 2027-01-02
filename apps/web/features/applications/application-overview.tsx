'use client';
import { api, iso, stage, type Application, type Resume } from '../../lib/api';
import { useQuery } from '@tanstack/react-query';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Field, Form } from '../../components/ui';
import { AddForm } from './add-form';
import { CompanyMessage } from './company-message';
import { ApplicationDetails } from './application-details';
import { ActivityControls } from './record-controls';
import { Reminders } from './reminders';
import { StatusForm } from './status-form';

/** What is going on now and what to do next. */
export function ApplicationOverview({ application: a }: { application: Application }) {
  const { t, label, date } = useLocale();
  const refresh = useRefresh();
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<Resume[]>('resumes') });
  const id = a.id;
  return (
    <div className="detail-grid">
      <div className="stack">
        {a.status === 'applied' && <Reminders id={id} />}
        <section className="panel">
          <h2>{t('Update application')}</h2>
          <p>{t('Status now: {status}', { status: label(stage(a.status)) })}</p>
          <StatusForm
            key={a.revision}
            application={{ ...a, resumeId: a.resume?.id }}
            resumes={resumes.data}
            submit={t('Update status')}
            onDone={() => void refresh()}
          />
        </section>
        {a.submittedAt && <CompanyMessage application={a} />}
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
      </div>
      <div className="stack">
        <ApplicationDetails application={a} />
      </div>
    </div>
  );
}
