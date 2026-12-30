'use client';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { startDemo } from './show';

export function DemoPage() {
  const { t } = useLocale();
  const router = useRouter();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const start = async () => {
    setPending(true);
    setError(null);
    try {
      await startDemo();
      // The pages must not show what they loaded for the other owner.
      client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'auth' });
      await client.invalidateQueries({ queryKey: ['auth'] });
      router.push('/resume/profile');
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
      setPending(false);
    }
  };
  return (
    <>
      <PageHeader
        title={t('Demo')}
        subtitle={t('The app shows itself: it types, clicks and explains. You only watch.')}
      />
      <section className="panel">
        <h2>{t('What you will see')}</h2>
        <ul>
          <li>{t('One profile and three vacancies: full stack, tester and DevOps')}</li>
          <li>{t('How the resume changes for each vacancy, and what never changes')}</li>
          <li>
            {t('Statuses, an interview, study with repetition, a mock interview and statistics')}
          </li>
        </ul>
        <p className="muted">
          {t(
            'It takes about 7 minutes. You can pause, go faster or leave at any time. The data is invented and kept apart: your own data is not shown and not changed.',
          )}
        </p>
        <ErrorNotice error={error} />
        <button className="button primary" disabled={pending} onClick={() => void start()}>
          {pending ? t('Preparing the demo…') : t('Start')}
        </button>
      </section>
    </>
  );
}
