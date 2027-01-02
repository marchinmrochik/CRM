'use client';
import Link from 'next/link';
import { api, type Application } from '../../lib/api';
import { dayAfter } from '../../lib/preparation';
import { fromZone } from '../../lib/zoned-time';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Badge, Field, Form } from '../../components/ui';
import { AddForm } from './add-form';
import { InterviewFields, InterviewTime } from './interview-time';
import { ActivityControls } from './record-controls';

/** The day of a moment on the clock of this computer. */
const dayOf = (moment: string) => dayAfter(0, new Date(moment));

export function ApplicationInterviews({ application: a }: { application: Application }) {
  const { t, label } = useLocale();
  const refresh = useRefresh();
  const id = a.id;
  return (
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
          {interview.status === 'scheduled' && (
            <div className="button-row">
              <a
                className="button"
                href={`/api/v1/applications/${id}/interviews/${interview.id}/calendar`}
                download="interview.ics"
              >
                {t('Add to a calendar (.ics)')}
              </a>
              {dayOf(interview.scheduledAt) >= dayAfter(1) && (
                <Link
                  className="button"
                  href={`/preparation/topics?vacancy=${a.vacancy.id}&until=${dayOf(interview.scheduledAt)}`}
                >
                  {t('Study its topics until this day')}
                </Link>
              )}
            </div>
          )}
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
              scheduledAt: fromZone(String(data.get('scheduledAt')), String(data.get('timezone'))),
              timezone: data.get('timezone'),
            })
          }
          onDone={() => void refresh()}
        >
          <InterviewFields required />
        </Form>
      </AddForm>
    </section>
  );
}
