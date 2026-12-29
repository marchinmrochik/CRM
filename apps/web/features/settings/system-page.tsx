'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Health } from '../../lib/api';
import { operationTitles, type OperationsSummary, type Run } from '../../lib/operations';
import { useLocale } from '../../components/locale';
import { RunDetail } from '../../components/operations/run-detail';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field, Form } from '../../components/ui';
import './settings.css';

export function SystemPage() {
  const { t } = useLocale();
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title={t('System activity')}
        subtitle={t('Know what is running and what needs attention.')}
      />
      <ServiceStatus />
      <TaskCheck onStarted={setSelected} />
      {selected && <RunDetail id={selected} />}
      <RecentTasks onSelect={setSelected} />
      <TaskSummary />
      <section className="panel">
        <h2>{t('If something is not working')}</h2>
        <p>{t('Run these commands in PowerShell in the project folder. Database state:')}</p>
        <code>./scripts/db.ps1 status</code>
        <p>{t('Recent database messages:')}</p>
        <code>./scripts/db.ps1 logs</code>
        <p className="muted">
          {t('Error messages include a request number that helps to find the cause.')}
        </p>
      </section>
    </>
  );
}
function ServiceStatus() {
  const { t, date, label } = useLocale();
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api<Health>('health/ready'),
    refetchInterval: 15000,
  });
  const value = (state?: string) => (health.isError ? 'unknown' : (state ?? 'checking'));
  return (
    <>
      <ErrorNotice error={health.error} />
      <div className="section-title">
        <p className="muted">
          {t('Checked {date} · Refreshes every 15 seconds', {
            date: date(health.data?.observedAt),
          })}
        </p>
        <button className="button" onClick={() => void health.refetch()}>
          {t('Check now')}
        </button>
      </div>
      <div className="service-grid">
        {[
          {
            name: 'Application service',
            state: health.isError ? 'unavailable' : value(health.data?.api),
            started: health.data?.startedAt,
          },
          { name: 'Database', state: value(health.data?.database) },
          {
            name: 'Background tasks',
            state: value(health.data?.worker),
            started: health.data?.workerStartedAt,
          },
          { name: 'Task queue', state: value(health.data?.redis) },
          { name: 'AI provider', state: value(health.data?.ai) },
        ].map((service) => (
          <section className="panel" key={service.name}>
            <h2>{t(service.name)}</h2>
            <span className={`badge badge-${service.state}`}>
              {['healthy', 'unavailable', 'checking', 'unknown'].includes(service.state)
                ? label(service.state)
                : t(service.state)}
            </span>
            {service.started && (
              <p className="muted">{t('Started {date}', { date: date(service.started) })}</p>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
function TaskCheck({ onStarted }: { onStarted: (id: string) => void }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const [scenario, setScenario] = useState('healthy');
  return (
    <section className="panel">
      <h2>{t('Check background tasks')}</h2>
      <p className="muted">{t('A test task uses none of your data and does not call AI.')}</p>
      <Form
        submit={t('Run test task')}
        onSubmit={async () => {
          const run = await api<Run>('operations/check', { scenario });
          onStarted(run.id);
          await client.invalidateQueries({ queryKey: ['operations'] });
        }}
      >
        <Field label={t('Test task behaviour')}>
          <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {[
              ['healthy', 'Succeeds'],
              ['transient', 'Fails once, then succeeds'],
              ['exhausted', 'Fails until you retry it'],
              ['permanent', 'Fails for good'],
              ['slow', 'Takes a long time'],
            ].map(([value, title]) => (
              <option key={value} value={value}>
                {t(title)}
              </option>
            ))}
          </select>
        </Field>
      </Form>
    </section>
  );
}
function RecentTasks({ onSelect }: { onSelect: (id: string) => void }) {
  const { t, date } = useLocale();
  const runs = useQuery({
    queryKey: ['operations'],
    queryFn: () => api<Run[]>('operations'),
    refetchInterval: 2000,
  });
  return (
    <section className="panel">
      <h2>{t('Recent tasks')}</h2>
      <p className="muted">
        {t('Errors stay in the history after a successful retry. The latest 100 tasks are shown.')}
      </p>
      <ErrorNotice error={runs.error} />
      {runs.isPending && <p role="status">{t('Loading tasks…')}</p>}
      {runs.data?.length === 0 && <p>{t('No tasks yet.')}</p>}
      <div className="operation-list">
        {runs.data?.map((run) => (
          <button
            type="button"
            key={run.id}
            className="operation-row"
            onClick={() => onSelect(run.id)}
          >
            <span>
              <strong>{t(operationTitles[run.kind] ?? run.kind)}</strong>
              <small>
                {date(run.createdAt)} ·{' '}
                {t('Attempts: {count} / {max}', {
                  count: run.attemptCount,
                  max: run.maxAttempts,
                })}
              </small>
            </span>
            <span className={`badge operation-${run.status}`}>{t(run.status)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
function TaskSummary() {
  const { t } = useLocale();
  const report = useQuery({
    queryKey: ['analytics', ''],
    queryFn: () => api<{ operations: OperationsSummary }>('analytics'),
  });
  if (!report.data) return <ErrorNotice error={report.error} />;
  const { states, failedAttempts, recoveredRuns, errorCodes } = report.data.operations;
  if (!states.length) return null;
  return (
    <section className="panel">
      <h2>{t('Task summary')}</h2>
      <div className="task-summary">
        {states.map((state) => (
          <span key={state.status}>
            {t(state.status)}: {state.count}
          </span>
        ))}
      </div>
      <p>
        {t('Failed attempts: {failed} · Tasks that succeeded after a retry: {recovered}', {
          failed: failedAttempts,
          recovered: recoveredRuns,
        })}
      </p>
      {errorCodes.map((error) => (
        <p key={error.code}>
          {error.code ?? t('Unknown')}: {error.count}
        </p>
      ))}
    </section>
  );
}
