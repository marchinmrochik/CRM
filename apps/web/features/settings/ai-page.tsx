'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  destinations,
  nextStep,
  statusNames,
  type AiOverview,
  type ProviderInfo,
  type Routing,
} from '../../lib/ai-settings';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { AiRoutingForm } from './ai-routing-form';
import { AiUsage } from './ai-usage';
import './settings.css';

const active = (status?: string) => ['queued', 'running', 'retrying'].includes(status ?? '');
export function AiPage() {
  const { t } = useLocale();
  const overview = useQuery({
    queryKey: ['ai-overview'],
    queryFn: () => api<AiOverview>('ai'),
    refetchInterval: ({ state }) =>
      state.data?.providers.some(
        ({ status, check }) => status === 'checking' || active(check?.status),
      )
        ? 1000
        : 5000,
  });
  const routing = useQuery({
    queryKey: ['settings', 'ai.routing'],
    queryFn: () => api<{ version: number; valid: boolean; value: Routing }>('settings/ai.routing'),
    refetchOnWindowFocus: false,
  });
  const error = overview.error ?? routing.error;
  return (
    <>
      <PageHeader
        title={t('AI')}
        subtitle={t('Choose who does the AI work. Everything in the app also works without it.')}
      />
      <ErrorNotice error={error} />
      {!error && !(overview.data && routing.data) && <p role="status">{t('Loading settings…')}</p>}
      {overview.data && routing.data && (
        <>
          {!overview.data.worker && (
            <p className="info-banner">
              {t('Background work is stopped, so the state of AI is unknown. Restart the app.')}
            </p>
          )}
          <section className="panel settings-panel">
            <h2>{t('Providers')}</h2>
            <p className="muted">
              {t('The check sends one very short request without your data.')}
            </p>
            <ul className="speech-models">
              {overview.data.providers.map((provider) => (
                <Provider key={provider.id} provider={provider} worker={overview.data.worker} />
              ))}
            </ul>
          </section>
          <AiRoutingForm
            key={routing.data.version}
            overview={overview.data}
            stored={routing.data}
          />
          <AiUsage />
          <section className="panel settings-panel">
            <h2>{t('What is sent')}</h2>
            <p>
              {t(
                'Only the text that one task needs, for example a vacancy, confirmed facts of your profile or your answer to a question. It goes to the provider of the task over the internet.',
              )}
            </p>
            <p>
              {t(
                'Never sent: your name, email, phone, address, personal links, other applications and notes. Contacts inside a text are replaced before sending.',
              )}
            </p>
          </section>
        </>
      )}
    </>
  );
}
function Provider({ provider, worker }: { provider: ProviderInfo; worker: boolean }) {
  const { t, date } = useLocale();
  const client = useQueryClient();
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);
  const { id, name, status, version, check } = provider;
  const step = nextStep(provider);
  const running = active(check?.status);
  const start = async () => {
    setPending(true);
    setError(null);
    try {
      await api('ai/check', { provider: id });
      await client.invalidateQueries({ queryKey: ['ai-overview'] });
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  return (
    <li>
      <h3>
        {name} {version && <span className="muted">{version}</span>}{' '}
        {status && (
          <span className={`badge${status === 'ready' ? ' badge-approved' : ''}`}>
            {t(statusNames[status] ?? status)}
          </span>
        )}
      </h3>
      {destinations[id] && <p>{t(destinations[id])}</p>}
      {step && (
        <p>
          {t(step.text)}
          {step.command && <code className="command">{step.command}</code>}
        </p>
      )}
      <ErrorNotice error={error} />
      <div role="status">
        {running && <p>{t('Checking the connection…')}</p>}
        {!running && check?.status === 'succeeded' && (
          <p>{t('The connection worked: {date}', { date: date(check.finishedAt) })}</p>
        )}
        {!running && check?.message && !step && status !== 'checking' && (
          <p className="info-banner">
            {t('Last check: {date}', { date: date(check.finishedAt) })}. {t(check.message)}
          </p>
        )}
      </div>
      <button
        type="button"
        className="button"
        disabled={pending || running || !worker}
        aria-label={t('Check connection: {name}', { name })}
        onClick={() => void start()}
      >
        {t('Check connection')}
      </button>
    </li>
  );
}
