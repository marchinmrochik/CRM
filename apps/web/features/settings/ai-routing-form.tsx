'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  recommendedFor,
  recommendedRouting,
  type AiOverview,
  type Route,
  type RouteStep,
  type Routing,
} from '../../lib/ai-settings';
import { operationTitles } from '../../lib/operations';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';

interface Stored {
  version: number;
  valid: boolean;
  value: Routing;
}
const off: Route = { provider: 'none', model: '', fallback: null };
export function AiRoutingForm({ overview, stored }: { overview: AiOverview; stored: Stored }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const refresh = useRefresh();
  const [value, setValue] = useState(stored.value);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(stored.value);
  useUnsavedChanges(dirty);
  const all = value.all ?? { ...off, provider: overview.defaultProvider?.id ?? 'none' };
  const setTask = (task: string, route: Route | null) => {
    const tasks = { ...value.tasks };
    if (route) tasks[task] = route;
    else delete tasks[task];
    setValue({ ...value, tasks });
  };
  const save = async () => {
    setPending(true);
    setError(null);
    try {
      const saved = await api<Stored>(
        'settings/ai.routing',
        { version: stored.version, value: { ...value, all } },
        'PUT',
      );
      client.setQueryData(['settings', 'ai.routing'], saved);
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
      setPending(false);
    }
  };
  const own = Object.keys(value.tasks).length;
  const usable = overview.providers.filter(
    ({ id, status }) => recommendedFor.includes(id) && status === 'ready',
  );
  return (
    <section className="panel settings-panel">
      <h2>{t('Who does the work')}</h2>
      {!stored.valid && (
        <p className="info-banner">
          {t('A part of the saved choice no longer fits, so those tasks are off. Check and save.')}
        </p>
      )}
      {!value.all && (
        <p className="muted">
          {t('Nothing is chosen here yet. The configuration file says: {name}.', {
            name: t(overview.defaultProvider?.name ?? 'No AI'),
          })}
        </p>
      )}
      {usable.length > 0 && (
        <div className="recommended">
          <p>
            {t(
              'Ready settings: simple tasks go to the quick model and spend less of the limit, resumes and reviews go to the strong one.',
            )}
          </p>
          <div className="button-row">
            {usable.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                className="button"
                onClick={() => setValue(recommendedRouting(id, overview))}
              >
                {t('Recommended for {name}', { name })}
              </button>
            ))}
          </div>
        </div>
      )}
      <fieldset className="plain-fieldset">
        <legend>{t('All tasks')}</legend>
        <RouteFields
          overview={overview}
          route={all}
          onChange={(route) => setValue({ ...value, all: route })}
        />
      </fieldset>
      <Field label={t('When the first provider cannot answer')}>
        <select
          value={value.fallbackRule}
          onChange={(event) =>
            setValue({ ...value, fallbackRule: event.target.value as Routing['fallbackRule'] })
          }
        >
          <option value="ask">{t('Ask me before using the second one')}</option>
          <option value="automatic">{t('Use the second one at once')}</option>
        </select>
      </Field>
      <details open={own > 0 || undefined}>
        <summary>{t('Different choice for some tasks: {count}', { count: own })}</summary>
        {overview.tasks.map((task) => {
          const route = value.tasks[task];
          const title = t(operationTitles[task] ?? task);
          return (
            <fieldset key={task} className="plain-fieldset">
              <legend>{title}</legend>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!route}
                  onChange={(event) => setTask(task, event.target.checked ? null : { ...all })}
                />
                {t('Same as for all tasks')}
              </label>
              {route && (
                <RouteFields
                  overview={overview}
                  route={route}
                  onChange={(next) => setTask(task, next)}
                />
              )}
            </fieldset>
          );
        })}
      </details>
      <ErrorNotice error={error} />
      <div className="button-row">
        <button className="button primary" disabled={pending} onClick={() => void save()}>
          {t('Save AI settings')}
        </button>
        <span role="status">{!dirty && stored.version > 0 && t('Saved.')}</span>
      </div>
    </section>
  );
}
function RouteFields({
  overview,
  route,
  onChange,
}: {
  overview: AiOverview;
  route: Route;
  onChange: (route: Route) => void;
}) {
  const { t } = useLocale();
  const { provider, fallback } = route;
  return (
    <>
      <StepFields
        label={t('Provider')}
        empty={t('No AI')}
        providers={overview.providers}
        step={route}
        onChange={(step) => {
          const next = step ?? off;
          const keep = next.provider !== 'none' && fallback?.provider !== next.provider;
          onChange({ ...next, fallback: keep ? fallback : null });
        }}
      />
      {provider !== 'none' && (
        <StepFields
          label={t('Second provider')}
          empty={t('None')}
          providers={overview.providers.filter((item) => item.id !== provider)}
          step={fallback}
          onChange={(step) => onChange({ ...route, fallback: step })}
        />
      )}
    </>
  );
}
function StepFields({
  label,
  empty,
  providers,
  step,
  onChange,
}: {
  label: string;
  empty: string;
  providers: AiOverview['providers'];
  step: RouteStep | null;
  onChange: (step: RouteStep | null) => void;
}) {
  const { t } = useLocale();
  const chosen = step && step.provider !== 'none' ? step : null;
  return (
    <div className="form-row">
      <Field label={label}>
        <select
          value={chosen?.provider ?? ''}
          onChange={(event) =>
            onChange(event.target.value ? { provider: event.target.value, model: '' } : null)
          }
        >
          <option value="">{empty}</option>
          {providers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      {chosen && (
        <Field label={t('Model (empty: the usual one)')}>
          <input
            value={chosen.model}
            maxLength={100}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => onChange({ ...chosen, model: event.target.value })}
          />
        </Field>
      )}
    </div>
  );
}
