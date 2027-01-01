'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { useRefresh } from '../../components/actions';
import { api } from '../../lib/api';

type Saved = { version: number; value: { folder: string; enabled: boolean; keep: number } };
type State = { active: boolean; enabled: boolean; warning: string | null; last: string | null };
const path = 'settings/application.backups';
export function BackupNotice({ details = false }: { details?: boolean }) {
  const { t, date } = useLocale();
  const status = useQuery({
    queryKey: ['backups'],
    queryFn: () => api<State>('backups/status'),
    refetchInterval: 60000,
  });
  const info = status.data;
  return (
    <>
      {details && <ErrorNotice error={status.error} />}
      {details && info?.enabled && (
        <p>
          {t('Last verified backup')} · {info.last ? date(info.last) : '—'}
          {info.active && ' · ' + t('Backup pending')}
        </p>
      )}
      {info?.warning && (
        <p className="error" role="alert">
          {t(info.warning)} {!details && <Link href="/settings/data">{t('Backup settings')}</Link>}
        </p>
      )}
    </>
  );
}
export function BackupSettings() {
  const { t } = useLocale();
  const refresh = useRefresh();
  const [editing, setEditing] = useState<Saved | null>(null);
  const [saved, setSaved] = useState(false);
  const query = useQuery({
    queryKey: ['settings', 'application.backups'],
    queryFn: () => api<Saved>(path),
  });
  const current = editing ?? query.data;
  return (
    <section className="panel settings-panel">
      <h2>{t('Daily backup')}</h2>
      <p className="muted">
        {t(
          'While the Windows app is running, copy the database and PDFs to an existing private folder outside Git. Avoid shared or cloud folders.',
        )}
      </p>
      <BackupNotice details />
      <ErrorNotice error={query.error} />
      {current && (
        <Form
          key={current.version}
          protectEdits
          submit={t('Save backup settings')}
          onSubmit={async (data) => {
            const enabled = data.has('enabled'),
              folder = String(data.get('folder')).trim();
            const keep = Number(data.get('keep'));
            if (
              enabled &&
              (!/^[a-zA-Z]:[\\/][^:<>"|?*\p{Cc}]*$/u.test(folder) ||
                folder.split(/[\\/]/).includes('..'))
            )
              throw new Error(t('Enter a full local Windows folder path.'));
            if (
              enabled &&
              !(await ask({
                text: t(
                  'Start copying all records and PDFs to this folder? Older automatic copies beyond the limit will be removed after verification.',
                ),
                action: t('Start copying'),
              }))
            )
              throw new Error(t('Backup settings unchanged.'));
            const updated = await api<Saved>(
              path,
              { version: current.version, value: { enabled, folder, keep } },
              'PUT',
            );
            setEditing(updated);
            setSaved(true);
            await refresh();
            setEditing(null);
          }}
        >
          <div
            onChange={() => {
              setEditing(current);
              setSaved(false);
            }}
          >
            <label className="check">
              <input type="checkbox" name="enabled" defaultChecked={current.value.enabled} />
              {t('Enable daily backups')}
            </label>
            <div className="form-row">
              <Field label={t('Local folder')}>
                <input
                  name="folder"
                  placeholder="D:\Backups"
                  autoComplete="off"
                  maxLength={500}
                  defaultValue={current.value.folder}
                />
              </Field>
              <Field label={t('Copies to keep')}>
                <input
                  name="keep"
                  type="number"
                  min={1}
                  max={365}
                  required
                  defaultValue={current.value.keep}
                />
              </Field>
            </div>
          </div>
        </Form>
      )}
      {saved && <p role="status">{t('Backup settings saved.')}</p>}
    </section>
  );
}
