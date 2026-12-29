'use client';
import { useEffect, useId, useRef } from 'react';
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
  return (
    <main className="login-shell">
      <title>{appName}</title>
      <div className="login-card">
        <LanguagePicker />
        <SignInMark />
        <h1>{appName}</h1>
        <p className="muted">{t('Your private workspace for a more intentional job search.')}</p>
        <PasswordForm error={error} />
      </div>
    </main>
  );
}
/** Covers the open page after the session ended. The page stays as it was, with everything typed. */
export function SignInAgain({ error }: { error: Error | null }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sign-in-again"
      aria-labelledby={title}
      onCancel={(event) => event.preventDefault()}
      // Browsers may close a dialog on a repeated Escape anyway.
      onClose={(event) => event.currentTarget.showModal()}
    >
      <div className="login-shell">
        <div className="login-card">
          <SignInMark />
          <h2 id={title}>{t('Sign in again')}</h2>
          <p className="muted">
            {t('Your session has ended. What you typed is still here: sign in and continue.')}
          </p>
          <PasswordForm error={error} />
        </div>
      </div>
    </dialog>
  );
}
function SignInMark() {
  return (
    <div className="brand-mark">
      <BriefcaseBusiness size={24} aria-hidden="true" />
    </div>
  );
}
function PasswordForm({ error }: { error: Error | null }) {
  const { t } = useLocale();
  const client = useQueryClient();
  return (
    <>
      <Form
        submit={t('Open workspace')}
        onSubmit={(data) => api('auth/login', { password: data.get('password') })}
        onDone={() => void client.invalidateQueries()}
      >
        <Field label={t('Owner password')}>
          <input type="password" name="password" autoComplete="current-password" required />
        </Field>
      </Form>
      <ErrorNotice error={error} />
      <small>{t('The password was created during setup and stays on this computer.')}</small>
    </>
  );
}
