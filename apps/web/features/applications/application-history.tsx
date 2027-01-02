'use client';
import { api, type Application } from '../../lib/api';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Field, Form } from '../../components/ui';
import { ActivityControls } from './record-controls';

export function ApplicationHistory({ application: a }: { application: Application }) {
  const { t, date, event: translateEvent } = useLocale();
  const refresh = useRefresh();
  const id = a.id;
  return (
    <div className="detail-grid">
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
        <h2>{t('Activity timeline')}</h2>
        <ol className="timeline">
          {a.events.map((event) => (
            <li key={event.id}>
              <strong>{translateEvent(event)}</strong>
              {!!event.metadata?.corrects && <small>{t('Status correction')}</small>}
              {event.type === 'milestone_voided' && <p>{String(event.metadata.reason ?? '')}</p>}
              <small>{date(event.occurredAt)}</small>
              {event.occurredAt !== event.recordedAt && (
                <small>{t('Recorded {date}', { date: date(event.recordedAt) })}</small>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
