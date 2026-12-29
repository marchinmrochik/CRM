'use client';
import { useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness } from 'lucide-react';
import { api } from '../../lib/api';
import { LanguagePicker, useLocale } from '../locale';
import { appName } from '../page-header';
import { ErrorNotice, Field, Form } from '../ui';

export function Connecting() {
  const { t } = useLocale();
  return (
    <main className="login-shell">
      <title>{appName}</title>
      <p className="muted" role="status">
        {t('Connecting to your workspace…')}
      </p>
    </main>
  );
}
export function SignIn({ error }: { error: Error | null }) {
  const { t } = useLocale();
  const client = useQueryClient();
  return (
    <main className="login-shell">
      <title>{appName}</title>
      <div className="login-card">
        <LanguagePicker />
        <div className="brand-mark">
          <BriefcaseBusiness size={24} />
        </div>
        <h1>{appName}</h1>
        <p className="muted">{t('Your private workspace for a more intentional job search.')}</p>
        <Form
          submit={t('Open workspace')}
          onSubmit={(data) => api('auth/login', { password: data.get('password') })}
          onDone={() => void client.invalidateQueries({ queryKey: ['auth'] })}
        >
          <Field label={t('Owner password')}>
            <input type="password" name="password" autoComplete="current-password" required />
          </Field>
        </Form>
        <ErrorNotice error={error} />
        <small>{t('The password was created during setup and stays on this computer.')}</small>
      </div>
    </main>
  );
}
