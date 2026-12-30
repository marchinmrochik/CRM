'use client';
import { ReminderSettings } from './reminder-settings';
import { NotificationSettings } from './notification-settings';
import { LogOut } from 'lucide-react';
import { LanguageSelect, useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { useSignOut } from '../../components/shell/use-sign-out';
import { ErrorNotice, Field } from '../../components/ui';
import './settings.css';

export function GeneralPage() {
  const { t } = useLocale();
  const { error, signOut } = useSignOut();
  return (
    <>
      <PageHeader title={t('Settings')} subtitle={t('Language, your data and system state.')} />
      <section className="panel settings-panel">
        <h2>{t('Language')}</h2>
        <Field label={t('Interface language')}>
          <LanguageSelect />
        </Field>
        <p className="muted">
          {t('What you write yourself is never translated and stays as you entered it.')}
        </p>
      </section>
      <ReminderSettings />
      <NotificationSettings />
      <section className="panel settings-panel">
        <h2>{t('Access')}</h2>
        <p className="muted">
          {t('After signing out you need the owner password to open the workspace again.')}
        </p>
        <ErrorNotice error={error} />
        <button className="button" onClick={signOut}>
          <LogOut size={17} aria-hidden="true" />
          {t('Sign out')}
        </button>
      </section>
    </>
  );
}
