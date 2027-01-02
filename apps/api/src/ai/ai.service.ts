import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parse } from '../crm.service';
import type { OperationRun, Prisma } from '../generated/prisma/client';
import { isAlive, OperationsService } from '../operations.service';
import { testRun } from '../config';
import { SettingsService } from '../settings.service';
import { aiFailures, allowsFallback } from './errors';
import { providerIds, providerNames, type ProviderId } from './provider';
import { routeFor, taskState, usable, type WorkerAi } from './routing';
import type { AiRunDetails } from './runner';
import { aiTasks, isAiTask, type AiTaskId } from './tasks';

export const connectionCheck = 'ai.check';
const checkable = ['claude-cli', 'codex-cli', 'openai-api', 'fake'] as const satisfies ProviderId[];
export type AiAvailability = ReturnType<typeof taskState> | 'worker_unavailable';
/** Stored with a run while the owner's choice of the fallback provider is in force. */
export interface RetryChoice {
  fallback?: ProviderId;
  /** Each time the limit is still used up, the run waits again instead of failing. */
  later?: true;
}
/** Limits of a subscription open again after some hours, so an hour between tries is enough. */
export const limitPause = 60 * 60000;
const usageDays = 7;
export interface ProviderView {
  id: ProviderId;
  name: string;
}
const providerView = (id: ProviderId): ProviderView => ({ id, name: providerNames[id] ?? id });
/** What the web app sees of an AI run. The input stays in PostgreSQL. */
export interface AiRunView {
  id: string;
  task: string;
  targetId: string | null;
  status: string;
  result: unknown;
  /** Known after the run has succeeded. */
  provider: ProviderView | null;
  /** What the owner already accepted or rejected from the result. */
  decisions: unknown;
  shortened: AiRunDetails['shortened'];
  errorCode: string | null;
  message: string | null;
  canRetry: boolean;
  /** The run waits until this time, because the limit was used up. */
  waitsUntil: Date | null;
  /** Set when the owner may repeat a failed run with the fallback provider. */
  fallback: ProviderView | null;
}
const unavailable: Record<Exclude<AiAvailability, 'ready'>, { code: string; message: string }> = {
  off: { code: 'AI_OFF', message: aiFailures.AI_OFF.message },
  not_configured: { code: 'AI_NOT_CONFIGURED', message: aiFailures.AI_NOT_CONFIGURED.message },
  worker_unavailable: {
    code: 'WORKER_UNAVAILABLE',
    message: 'Background work is stopped, so AI cannot start. Restart the app or continue by hand.',
  },
};
/** Starts AI tasks and reads their results. Results are never applied here. */
@Injectable()
export class AiService {
  constructor(
    @Inject(OperationsService) private readonly operations: OperationsService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}
  private async routing(ownerId: string) {
    const [{ value }, worker] = await Promise.all([
      this.settings.get(ownerId, 'ai.routing'),
      this.operations.lastWorker(),
    ]);
    const ai = isAlive(worker) ? (worker.ai as unknown as WorkerAi) : null;
    return {
      ai,
      rule: value.fallbackRule,
      route: (task: AiTaskId) => routeFor(value, task, ai?.defaultProvider ?? 'none'),
    };
  }
  async tasks(ownerId: string) {
    const { ai, route } = await this.routing(ownerId);
    return Object.fromEntries(
      (Object.keys(aiTasks) as AiTaskId[]).map((task) => [
        task,
        {
          state: ai ? taskState(route(task), ai) : ('worker_unavailable' as const),
          provider: ai ? providerView(route(task).provider) : null,
        },
      ]),
    );
  }
  /** What the settings screen shows. No key is a part of it, only whether one is set. */
  async overview(ownerId: string) {
    const { ai } = await this.routing(ownerId);
    const checks = await Promise.all(
      checkable.map((id) => this.operations.latest(ownerId, connectionCheck, id)),
    );
    return {
      worker: !!ai,
      defaultProvider: ai && providerView(ai.defaultProvider),
      tasks: Object.keys(aiTasks) as AiTaskId[],
      providers: checkable
        .filter((id) => id !== 'fake' || testRun)
        .map((id) => {
          const run = checks[checkable.indexOf(id)];
          return {
            ...providerView(id),
            status: ai?.providers[id] ?? null,
            version: ai?.versions?.[id] ?? null,
            check: run && {
              id: run.id,
              status: run.status,
              message: run.status === 'failed' ? run.errorReason : null,
              finishedAt: run.updatedAt,
            },
          };
        }),
    };
  }
  /** Looks at the program or key again and sends one tiny request without private data. */
  async check(ownerId: string, body: unknown) {
    const { provider, model } = parse(
      z.strictObject({
        provider: z.enum(checkable),
        model: z.string().trim().max(100).default(''),
      }),
      body,
    );
    const { id } = await this.operations.create(
      ownerId,
      connectionCheck,
      provider,
      `${connectionCheck}:${randomUUID()}`,
      { model },
    );
    return { id };
  }
  /** Throws the reason when a task cannot start now. */
  async assertReady(ownerId: string, task: AiTaskId) {
    const { state } = (await this.tasks(ownerId))[task];
    if (state !== 'ready') throw new BadRequestException(unavailable[state]);
  }
  /**
   * Runs of a task with the same key are shared until they fail or are cancelled. Without a key every call
   * starts a new run.
   */
  async start(
    ownerId: string,
    task: AiTaskId,
    input: unknown,
    { targetId = null, key = randomUUID() }: { targetId?: string | null; key?: string } = {},
  ): Promise<AiRunView> {
    await this.assertReady(ownerId, task);
    const data = parse<unknown>(aiTasks[task].input, input) as Prisma.InputJsonValue;
    const run = await this.operations.create(ownerId, task, targetId, `${task}:${key}`, data, true);
    return this.view(ownerId, run);
  }
  async get(ownerId: string, id: string) {
    return this.view(ownerId, await this.find(ownerId, id));
  }
  /** The newest run of a task for one record, or for a task without a record when it is left out. */
  async latest(ownerId: string, query: unknown): Promise<{ run: AiRunView | null }> {
    const { task, targetId } = parse(
      z.object({
        task: z.enum(Object.keys(aiTasks) as [AiTaskId, ...AiTaskId[]]),
        targetId: z.string().min(1).max(100).optional(),
      }),
      query,
    );
    const run = await this.operations.latest(ownerId, task, targetId ?? null);
    return { run: run && (await this.view(ownerId, run)) };
  }
  async retry(ownerId: string, id: string, body: unknown) {
    const { fallback, later } = parse(
      z
        .object({
          fallback: z.enum(providerIds).nullable(),
          later: z.boolean().default(false),
        })
        .strict(),
      body,
    );
    const run = await this.find(ownerId, id);
    if (later && (fallback || run.errorCode !== 'AI_LIMIT'))
      throw new BadRequestException('Only a run that met the usage limit can wait for it.');
    if (fallback && fallback !== (await this.offeredFallback(ownerId, run)))
      throw new ConflictException({
        code: 'AI_FALLBACK_CHANGED',
        message: aiFailures.AI_FALLBACK_CHANGED.message,
      });
    const choice: RetryChoice = { ...(fallback && { fallback }), ...(later && { later }) };
    const at = later ? new Date(Date.now() + limitPause) : undefined;
    const next = await this.operations.retry(ownerId, id, { ...choice }, at);
    return this.view(ownerId, next);
  }
  /** What finished runs of the last days took, by task. Failed ones are not counted. */
  async usage(ownerId: string) {
    const rows = await this.operations.db.operationRun.findMany({
      where: {
        ownerId,
        kind: { in: Object.keys(aiTasks) },
        status: 'succeeded',
        completedAt: { gte: new Date(Date.now() - usageDays * 86400000) },
      },
      select: { kind: true, details: true },
    });
    const tasks = new Map<string, { runs: number; inputTokens: number; outputTokens: number }>();
    for (const { kind, details } of rows) {
      const { usage } = details as Partial<AiRunDetails>;
      const sum = tasks.get(kind) ?? { runs: 0, inputTokens: 0, outputTokens: 0 };
      tasks.set(kind, {
        runs: sum.runs + 1,
        inputTokens: sum.inputTokens + (usage?.inputTokens ?? 0),
        outputTokens: sum.outputTokens + (usage?.outputTokens ?? 0),
      });
    }
    return {
      days: usageDays,
      tasks: [...tasks]
        .map(([task, sum]) => ({ task, ...sum }))
        .sort((a, b) => b.inputTokens + b.outputTokens - a.inputTokens - a.outputTokens),
    };
  }
  async cancel(ownerId: string, id: string) {
    await this.find(ownerId, id);
    return this.view(ownerId, await this.operations.cancel(ownerId, id));
  }
  private async find(ownerId: string, id: string) {
    const run = await this.operations.get(ownerId, id);
    if (!isAiTask(run.kind)) throw new NotFoundException('Operation not found.');
    return run;
  }
  private async offeredFallback(ownerId: string, run: OperationRun): Promise<ProviderId | null> {
    const chosen = (run.details as RetryChoice).fallback;
    if (run.status !== 'failed' || !run.retryable || !allowsFallback(run.errorCode) || chosen)
      return null;
    const { ai, rule, route } = await this.routing(ownerId);
    const next = route(run.kind as AiTaskId).fallback;
    return rule === 'ask' && next && usable(ai?.providers[next.provider], next.model)
      ? next.provider
      : null;
  }
  private async view(ownerId: string, run: OperationRun): Promise<AiRunView> {
    const details = run.details as Partial<AiRunDetails>;
    const failed = run.status === 'failed';
    const fallback = await this.offeredFallback(ownerId, run);
    return {
      id: run.id,
      task: run.kind,
      targetId: run.targetId,
      status: run.status,
      result: run.output,
      provider: details.provider ? providerView(details.provider) : null,
      decisions: run.decisions,
      shortened: details.shortened ?? null,
      errorCode: failed ? run.errorCode : null,
      message: failed ? run.errorReason : null,
      canRetry: failed && run.retryable && run.maxAttempts < 30,
      waitsUntil:
        run.status === 'retrying' && (run.details as RetryChoice).later ? run.nextAttemptAt : null,
      fallback: fallback && providerView(fallback),
    };
  }
}
