'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { api } from '../../lib/api';

interface Stored {
  version: number;
  value: {
    enabled: boolean;
    everyMinutes: number;
    quietFrom: string;
    quietTo: string;
    neutral: boolean;
  };
}
interface Status {
  supported: boolean | null;
  test: { id: string; status: string; message: string | null } | null;
}
const path = 'settings/application.notifications';
const settingKey = ['settings', 'application.notifications'];
const statusKey = ['notifications'];
const intervals = [30, 60, 120, 240, 480, 1440];
const working = (status?: string) => ['queued', 'running', 'retrying'].includes(status ?? '');

export function NotificationSettings() {
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const query = useQuery({ queryKey: settingKey, queryFn: () => api<Stored>(path) });
  const status = useQuery({
    queryKey: statusKey,
    queryFn: () => api<Status>('notifications'),
    refetchInterval: ({ state }) => (working(state.data?.test?.status) ? 1000 : false),
  });
  const supported = status.data?.supported;
  const test = status.data?.test?.id === sentId ? status.data?.test : null;
  const interval = (minutes: number) =>
    minutes < 60
      ? t('Every {count} min', { count: minutes })
      : minutes === 1440
        ? t('Once a day')
        : t('Every {count} h', { count: minutes / 60 });
  async function sendTest() {
    setError(null);
    try {
      setSentId((await api<{ id: string }>('notifications/test', {})).id);
      await client.invalidateQueries({ queryKey: statusKey });
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
  }
  return (
    <section className="panel settings-panel">
      <h2>{t('Windows notifications')}</h2>
      <p className="muted">
        {t(
          'A short reminder about questions for today and applications that wait for you. It comes while the app is running and shows only numbers.',
        )}
      </p>
      <ErrorNotice error={query.error ?? status.error ?? error} />
      {supported === false && (
        <p className="info-banner">
          {t('This system cannot show notifications. Everything due is still listed on Today.')}
        </p>
      )}
      {supported === null && (
        <p className="info-banner">
          {t('Background work is stopped, so reminders cannot come. Restart the app.')}
        </p>
      )}
      {query.data && (
        <Form
          key={query.data.version}
          protectEdits
          submit={t('Save notifications')}
          onSubmit={async (data) => {
            const value = {
              enabled: data.get('enabled') === 'on',
              everyMinutes: Number(data.get('every')),
              quietFrom: data.get('from'),
              quietTo: data.get('to'),
              neutral: data.get('neutral') === 'on',
              language: locale,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            };
            client.setQueryData(
              settingKey,
              await api<Stored>(path, { version: query.data.version, value }, 'PUT'),
            );
            setSaved(true);
          }}
        >
          <div onChange={() => setSaved(false)}>
            <label className="check">
              <input name="enabled" type="checkbox" defaultChecked={query.data.value.enabled} />
              {t('Show notifications')}
            </label>
            <div className="form-row">
              <Field label={t('How often')}>
                <select name="every" defaultValue={query.data.value.everyMinutes}>
                  {[...new Set([...intervals, query.data.value.everyMinutes])]
                    .sort((a, b) => a - b)
                    .map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {interval(minutes)}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label={t('Quiet from')}>
                <input name="from" type="time" required defaultValue={query.data.value.quietFrom} />
              </Field>
              <Field label={t('Quiet until')}>
                <input name="to" type="time" required defaultValue={query.data.value.quietTo} />
              </Field>
            </div>
            <p className="hint">
              {t('An interview is announced an hour before it starts, also in quiet hours.')}
            </p>
            <label className="check">
              <input name="neutral" type="checkbox" defaultChecked={query.data.value.neutral} />
              {t('Hide details: say only that something is due')}
            </label>
          </div>
        </Form>
      )}
      {saved && <p role="status">{t('Notifications saved.')}</p>}
      {supported && (
        <div className="button-row">
          <button
            type="button"
            className="button"
            disabled={working(test?.status)}
            onClick={() => void sendTest()}
          >
            {t('Send a test notification')}
          </button>
        </div>
      )}
      <div role="status">
        {test?.status === 'succeeded' && (
          <p>{t('Sent. If you did not see it, check Do not disturb in Windows.')}</p>
        )}
        {test?.status === 'failed' && (
          <p className="error">{t(test.message ?? 'Request failed.')}</p>
        )}
      </div>
    </section>
  );
}
