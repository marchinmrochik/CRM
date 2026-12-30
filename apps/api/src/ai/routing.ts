import { z } from 'zod';
import { testRun } from '../config';
import { providerIds, type ProviderId, type ProviderStatus } from './provider';
import { aiTasks, type AiTaskId } from './tasks';

const step = z
  .object({
    provider: z
      .enum(providerIds)
      .refine((id) => id !== 'fake' || testRun, 'The test provider works only in a test run.'),
    model: z.string().trim().max(100).default(''),
  })
  .strict();
const route = step
  .extend({ fallback: step.nullable().default(null) })
  .refine(
    ({ provider, fallback }) => !fallback || ![provider, 'none'].includes(fallback.provider),
    'Choose a different provider as the fallback.',
  );
export type RouteStep = z.infer<typeof step>;
export type Route = z.infer<typeof route>;

/** Without a stored route every task uses the default provider from the environment. */
export const aiRoutingSchema = z
  .object({
    fallbackRule: z.enum(['ask', 'automatic']).default('ask'),
    all: route.nullable().default(null),
    tasks: z
      .partialRecord(z.enum(Object.keys(aiTasks) as [AiTaskId, ...AiTaskId[]]), route)
      .default({}),
  })
  .strict();
export type AiRouting = z.infer<typeof aiRoutingSchema>;

const off: Route = { provider: 'none', model: '', fallback: null };
/**
 * Reads a stored value that no longer fits, for example after a provider or task was removed.
 * Valid parts stay. Whatever the owner chose instead of the rest is unknown, so nothing is sent:
 * those tasks are off and do not use the default provider from the environment.
 */
export function repairAiRouting(stored: unknown): AiRouting {
  const value = record(stored);
  const tasks = record(value.tasks);
  return {
    fallbackRule: value.fallbackRule === 'automatic' ? 'automatic' : 'ask',
    all: repairRoute(value.all),
    tasks: Object.fromEntries(
      Object.keys(aiTasks)
        .filter((task) => Object.hasOwn(tasks, task))
        .map((task) => [task, repairRoute(tasks[task])]),
    ),
  };
}
function repairRoute(stored: unknown): Route {
  const whole = route.safeParse(stored);
  if (whole.success) return whole.data;
  const { provider, model } = record(stored);
  const primary = step.safeParse({ provider, model });
  return primary.success ? { ...primary.data, fallback: null } : off;
}
const record = (value: unknown) =>
  (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;

/** What the worker can use. It reports this with its heartbeat, because only it knows the keys. */
export interface WorkerAi {
  defaultProvider: ProviderId;
  providers: Partial<Record<ProviderId, ProviderStatus>>;
  /** Versions of the programs on this computer. */
  versions?: Partial<Record<ProviderId, string | null>>;
}
export const routeFor = (routing: AiRouting, task: AiTaskId, fallbackProvider: ProviderId): Route =>
  routing.tasks[task] ?? routing.all ?? { provider: fallbackProvider, model: '', fallback: null };

export const usable = (status: ProviderStatus | undefined, model: string) =>
  status === 'ready' || (status === 'needs_model' && !!model);

export function taskState(selected: Route, ai: WorkerAi): 'ready' | 'off' | 'not_configured' {
  if (selected.provider === 'none') return 'off';
  return [selected, selected.fallback].some(
    (item) => item && usable(ai.providers[item.provider], item.model),
  )
    ? 'ready'
    : 'not_configured';
}
export function overallState(routing: AiRouting, ai: WorkerAi) {
  const states = (Object.keys(aiTasks) as AiTaskId[]).map((task) =>
    taskState(routeFor(routing, task, ai.defaultProvider), ai),
  );
  return states.includes('ready')
    ? 'configured'
    : states.includes('not_configured')
      ? 'configuration_required'
      : 'disabled';
}
