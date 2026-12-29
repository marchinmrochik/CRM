'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useLocale } from './locale';
import { ErrorNotice } from './ui';
import './ai-task.css';

type Availability = 'ready' | 'off' | 'not_configured' | 'worker_unavailable';
export interface AiRun<T = unknown> {
  id: string;
  task: string;
  status: 'queued' | 'running' | 'retrying' | 'succeeded' | 'failed' | 'cancelled';
  result: T | null;
  shortened: { originalChars: number; sentChars: number } | null;
  message: string | null;
  canRetry: boolean;
  fallback: string | null;
}
const active = (run?: AiRun) => !!run && ['queued', 'running', 'retrying'].includes(run.status);
const providerNames: Record<string, string> = { 'openai-api': 'OpenAI' };
const unavailable: Record<Exclude<Availability, 'ready'>, string> = {
  off: 'AI is off.',
  not_configured:
    'The AI service is not set up or did not accept the sign-in. Check its key or sign-in, then try again.',
  worker_unavailable:
    'Background work is stopped, so AI cannot start. Restart the app or continue by hand.',
};

/**
 * Starts one AI task, waits for it and gives its result. `latestRunId` is a run of an earlier
 * visit. The result is only shown; the feature applies it after the owner confirms.
 */
export function useAiTask<T>(task: string, latestRunId?: string | null) {
  const client = useQueryClient();
  const [openedId, open] = useState<string | null>(null);
  const runId = openedId ?? latestRunId ?? null;
  const tasks = useQuery({
    queryKey: ['ai-tasks'],
    queryFn: () => api<Record<string, { state: Availability }>>('ai/tasks'),
    refetchInterval: 5000,
  });
  const run = useQuery({
    queryKey: ['ai-run', runId],
    queryFn: () => api<AiRun<T>>(`ai/runs/${runId}`),
    enabled: !!runId,
    refetchInterval: (query) => (active(query.state.data) ? 1500 : false),
  });
  const send = async (path: string, body: unknown) => {
    try {
      const next = await api<AiRun<T>>(path, body);
      client.setQueryData(['ai-run', next.id], next);
      open(next.id);
      return next;
    } catch (error) {
      // The refusal may mean that the run or the settings changed since they were shown.
      void client.invalidateQueries({ queryKey: ['ai-run', runId] });
      void client.invalidateQueries({ queryKey: ['ai-tasks'] });
      throw error;
    }
  };
  return {
    state: tasks.data?.[task]?.state,
    runId,
    run: run.data,
    error: run.error ?? tasks.error,
    open,
    /** `path` is the endpoint of the feature that prepares the input and starts the task. */
    start: send,
    /** `fallback` is the provider offered by the run; the server refuses any other. */
    retry: (fallback: string | null = null) => send(`ai/runs/${runId}/retry`, { fallback }),
    cancel: () => send(`ai/runs/${runId}/cancel`, {}),
  };
}

/** Everything about a run except its result. `manual` says how to do the same work without AI. */
export function AiTaskStatus({ ai, manual }: { ai: ReturnType<typeof useAiTask>; manual: string }) {
  const { t, locale } = useLocale();
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const action = useMutation({ mutationFn: (run: () => Promise<unknown>) => run() });
  const { state, run } = ai;
  const button = (text: string, onClick: () => Promise<unknown>) => (
    <button
      type="button"
      className="button"
      disabled={action.isPending}
      onClick={() => action.mutate(onClick)}
    >
      {text}
    </button>
  );
  return (
    <div className="ai-status">
      <ErrorNotice error={action.error ?? ai.error} />
      <div role="status">
        {state && state !== 'ready' && (
          <p className="info-banner">
            {t(unavailable[state])} {manual}
          </p>
        )}
        {active(run) && (
          <p>
            {t(
              run!.status === 'retrying'
                ? 'The first try did not work. AI will try again in a moment.'
                : 'AI is working. This can take a few minutes; you can leave this page.',
            )}
          </p>
        )}
        {run?.status === 'cancelled' && <p>{t('Cancelled. Nothing was changed.')}</p>}
        {run?.status === 'failed' && (
          <p className="info-banner">
            {t(run.message ?? 'Request failed.')} {state === 'ready' && manual}
          </p>
        )}
        {run?.status === 'succeeded' && run.shortened && (
          <p className="info-banner">
            {t(
              'The text was too long for AI: it read {sent} of {total} characters, without the middle part. Check that part yourself.',
              { sent: count(run.shortened.sentChars), total: count(run.shortened.originalChars) },
            )}
          </p>
        )}
      </div>
      {active(run) && <div className="button-row">{button(t('Cancel'), ai.cancel)}</div>}
      {run?.status === 'failed' && run.canRetry && state === 'ready' && (
        <div className="button-row">
          {button(t('Try again'), () => ai.retry())}
          {run.fallback &&
            button(
              t('Try with {provider}', { provider: providerNames[run.fallback] ?? run.fallback }),
              () => ai.retry(run.fallback),
            )}
        </div>
      )}
    </div>
  );
}
