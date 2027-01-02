'use client';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useLocale } from './locale';
import { ErrorNotice } from './ui';
import './ai-task.css';

type Availability = 'ready' | 'off' | 'not_configured' | 'worker_unavailable';
export interface AiProvider {
  id: string;
  name: string;
}
export interface AiRun<T = unknown> {
  id: string;
  task: string;
  targetId: string | null;
  status: 'queued' | 'running' | 'retrying' | 'succeeded' | 'failed' | 'cancelled';
  result: T | null;
  /** Known after the run has succeeded. */
  provider: AiProvider | null;
  decisions: Record<string, { decision: string; at: string }>;
  shortened: { originalChars: number; sentChars: number } | null;
  errorCode: string | null;
  message: string | null;
  canRetry: boolean;
  /** The run waits until this time, because the limit was used up. */
  waitsUntil: string | null;
  /** The provider that the owner may try after a failure. */
  fallback: AiProvider | null;
}
export const isActiveRun = (run?: AiRun | null) =>
  !!run && ['queued', 'running', 'retrying'].includes(run.status);
const unavailable: Record<Exclude<Availability, 'ready'>, string> = {
  off: 'AI is off.',
  not_configured:
    'The AI service is not set up or did not accept the sign-in. Check its key or sign-in, then try again.',
  worker_unavailable:
    'Background work is stopped, so AI cannot start. Restart the app or continue by hand.',
};

const useAiTasks = (enabled = true) =>
  useQuery({
    queryKey: ['ai-tasks'],
    queryFn: () => api<Record<string, { state: Availability }>>('ai/tasks'),
    refetchInterval: 5000,
    enabled,
  });
/** Whether a task can start now. Undefined until it is known. */
export const useAiState = (task: string, enabled = true) => useAiTasks(enabled).data?.[task]?.state;

/**
 * Starts one AI task, waits for it and gives its result, also after a reload. `targetId` is the
 * record that the task works on, or null for a task without a record. The result is only shown; the
 * feature applies it after the owner confirms.
 *
 * `onFinish` is called once when a run that this page saw waiting or running ends, whatever the
 * outcome. It is not called for a run that had already ended when the page was opened.
 */
export function useAiTask<T>(
  task: string,
  targetId: string | null,
  { onFinish }: { onFinish?: (run: AiRun<T>) => void } = {},
) {
  const client = useQueryClient();
  const scope = `${task} ${targetId ?? ''}`;
  // Both belong to one target and are ignored when the component moves on to another one.
  const [opened, setOpened] = useState<{ scope: string; id: string } | null>(null);
  const [failure, setFailure] = useState<{ scope: string; error: Error } | null>(null);
  const [pending, setPending] = useState(0);
  const openedId = opened?.scope === scope ? opened.id : null;
  const latestKey = ['ai-run', task, targetId];
  const runKey = openedId ? [...latestKey, openedId] : latestKey;
  const tasks = useAiTasks();
  const query = useQuery({
    queryKey: runKey,
    queryFn: async () => {
      const shown = client.getQueryData<AiRun<T> | null>(runKey);
      const id = openedId ?? (isActiveRun(shown) ? shown!.id : null);
      if (id) return api<AiRun<T>>(`ai/runs/${id}`);
      const search = new URLSearchParams({ task, ...(targetId ? { targetId } : {}) });
      return (await api<{ run: AiRun<T> | null }>(`ai/runs?${search}`)).run;
    },
    refetchInterval: ({ state: { data } }) =>
      data?.waitsUntil ? 30000 : isActiveRun(data) ? 1500 : false,
  });
  const run = query.data ?? null;

  const finish = useRef(onFinish);
  useEffect(() => {
    finish.current = onFinish;
  });
  const waiting = useRef(new Set<string>());
  useEffect(() => {
    if (!run) return;
    if (isActiveRun(run)) waiting.current.add(run.id);
    else if (waiting.current.delete(run.id)) finish.current?.(run);
  }, [run]);

  /** Never rejects: AiTaskStatus shows the error, and the result is null. */
  const send = async (key: unknown[], path: string, body: unknown) => {
    setFailure(null);
    setPending((count) => count + 1);
    try {
      const next = await api<AiRun<T>>(path, body);
      // An answer that is still on its way describes the state before this request.
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, next);
      return next;
    } catch (error) {
      setFailure({ scope, error: error instanceof Error ? error : new Error('Request failed.') });
      // The refusal may mean that the run or the settings changed since they were shown.
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['ai-tasks'] });
      return null;
    } finally {
      setPending((count) => count - 1);
    }
  };
  return {
    /** The latest run is not known yet. */
    loading: query.isPending,
    state: tasks.data?.[task]?.state,
    run,
    error: (failure?.scope === scope ? failure.error : null) ?? query.error ?? tasks.error,
    pending: pending > 0,
    /** Shows an earlier run of the same target instead of the latest one. */
    open: (id: string) => setOpened({ scope, id }),
    /** `path` is the endpoint of the feature that prepares the input and starts the task. */
    start: async (path: string, body: unknown) => {
      const started = await send(latestKey, path, body);
      if (started) setOpened((current) => (current?.scope === scope ? null : current));
      return started;
    },
    /** `fallback` is the provider offered by the run; the server refuses any other. */
    retry: (fallback: string | null = null, later = false) =>
      send(runKey, `ai/runs/${run?.id}/retry`, { fallback, later }),
    cancel: () => send(runKey, `ai/runs/${run?.id}/cancel`, {}),
  };
}

/** Why AI cannot start now. `manual` says how to do the same work without it. */
export function AiStateNote({ state, manual }: { state?: Availability; manual: string }) {
  const { t } = useLocale();
  return state && state !== 'ready' ? (
    <p className="info-banner">
      {t(unavailable[state])} {manual}
    </p>
  ) : null;
}
/** Everything about a run except its result. `manual` says how to do the same work without AI. */
export function AiTaskStatus({ ai, manual }: { ai: ReturnType<typeof useAiTask>; manual: string }) {
  const { t, locale, date } = useLocale();
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const { state, run } = ai;
  const button = (text: string, onClick: () => Promise<unknown>) => (
    <button type="button" className="button" disabled={ai.pending} onClick={() => void onClick()}>
      {text}
    </button>
  );
  return (
    <div className="ai-status">
      <ErrorNotice error={ai.error} />
      <div role="status">
        <AiStateNote state={state} manual={manual} />
        {isActiveRun(run) && (
          <p>
            {run!.waitsUntil
              ? t('The usage limit is reached. AI will try again by itself: {date}. {manual}', {
                  date: date(run!.waitsUntil),
                  manual,
                })
              : t(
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
      {isActiveRun(run) && <div className="button-row">{button(t('Cancel'), ai.cancel)}</div>}
      {run?.status === 'failed' && run.canRetry && state === 'ready' && (
        <div className="button-row">
          {button(t('Try again'), () => ai.retry())}
          {run.fallback &&
            button(t('Try with {provider}', { provider: run.fallback.name }), () =>
              ai.retry(run.fallback!.id),
            )}
          {run.errorCode === 'AI_LIMIT' &&
            button(t('Repeat by itself when the limit opens'), () => ai.retry(null, true))}
        </div>
      )}
    </div>
  );
}
