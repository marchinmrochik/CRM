'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { useRefresh } from '../../components/actions';
import { api } from '../../lib/api';
type Periods = { version: number; value: { followUpDays: number; silenceDays: number } };
const path = 'settings/application.reminders';
export function ReminderSettings() {
  const { t } = useLocale();
  const refresh = useRefresh();
  const [editing, setEditing] = useState<Periods | null>(null);
  const [saved, setSaved] = useState(false);
  const query = useQuery({
    queryKey: ['settings', 'application.reminders'],
    queryFn: () => api<Periods>(path),
  });
  const current = editing ?? query.data;
  return (
    <section className="panel settings-panel">
      <h2>{t('Application reminders')}</h2>
      <p className="muted">
        {t(
          'Changes recalculate all pending reminders, including earlier applications. Days follow your local calendar. Dismissed items stay hidden. Status changes only when you confirm.',
        )}
      </p>
      <ErrorNotice error={query.error} />
      {current && (
        <Form
          key={current.version}
          protectEdits
          submit={t('Save reminder periods')}
          onSubmit={async (data) => {
            const updated = await api<Periods>(
              path,
              {
                version: current.version,
                value: {
                  followUpDays: Number(data.get('follow')),
                  silenceDays: Number(data.get('silence')),
                },
              },
              'PUT',
            );
            setEditing(updated);
            setSaved(true);
            await refresh();
            setEditing(null);
          }}
        >
          <div
            className="form-row"
            onChange={() => {
              setEditing(current);
              setSaved(false);
            }}
          >
            <Field label={t('Follow up after (days)')}>
              <input
                name="follow"
                required
                type="number"
                min={1}
                max={365}
                defaultValue={current.value.followUpDays}
              />
            </Field>
            <Field label={t('Suggest no response after (days)')}>
              <input
                name="silence"
                required
                type="number"
                min={1}
                max={365}
                defaultValue={current.value.silenceDays}
              />
            </Field>
          </div>
        </Form>
      )}
      {saved && <p role="status">{t('Reminder periods saved.')}</p>}
    </section>
  );
}
