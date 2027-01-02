import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Database } from './database';
import { CrmService } from './crm.service';
import { assertLetterCurrent } from './cover-letter';
import { ReadbackError } from './resume-readback';
import { ResumeService } from './resume.service';
import { OperationsService, workerInterrupted } from './operations.service';
import { scheduleBackup, runBackup } from './backups';
import { settings, testRun } from './config';
import { localOwner } from './owner';
import { OperationError } from './operation-error';
import { SettingsService } from './settings.service';
import { childEnvironment } from './ai/child-environment';
import { connectionCheck } from './ai/ai.service';
import type { ProviderId } from './ai/provider';
import {
  checkConnection,
  defaultProvider,
  providers,
  refreshProviders,
  workerAi,
} from './ai/providers';
import { overallState, routeFor } from './ai/routing';
import { AiService, limitPause, type RetryChoice } from './ai/ai.service';
import { AiError } from './ai/errors';
import type { Contacts } from './ai/redaction';
import { runAiTask } from './ai/runner';
import { aiTasks, isAiTask, type AiTaskId } from './ai/tasks';
import type { InterviewTurn } from './ai/tasks/interview-turn';
import type { GeneratedQuestion } from './ai/tasks/questions-generate';
import { FeedService, feedCheck } from './feed/feed.service';
import { MockService } from './preparation/mock.service';
import { NotificationService } from './notifications/notification.service';
import { systemSender } from './notifications/sender';
import { PlanService } from './preparation/plan.service';
import { StudyService } from './preparation/study.service';
import { GenerationService } from './preparation/generation.service';
import type { AiTask } from './ai/task';
import type { OperationRun, Prisma } from './generated/prisma/client';

const workerId = randomUUID(),
  db = new Database(),
  resumes = new ResumeService(db, new CrmService(db)),
  operations = new OperationsService(db, resumes),
  appSettings = new SettingsService(db),
  ai = new AiService(operations, appSettings),
  study = new StudyService(db),
  generation = new GenerationService(db, operations, ai),
  mocks = new MockService(db, operations, ai, study, appSettings),
  feed = new FeedService(db, appSettings, operations, study),
  notifications = new NotificationService(
    db,
    appSettings,
    new PlanService(db, study),
    systemSender,
  );
/** Jobs in progress; aborted when the owner cancels a run or the worker stops. */
const active = new Set<AbortController>();
const connection = {
  password: settings.REDIS_PASSWORD,
  host: settings.REDIS_HOST,
  port: settings.REDIS_HOST === 'redis' ? 6379 : settings.REDIS_PORT,
  maxRetriesPerRequest: null,
};
const queue = new Queue('jobhunt-operations', {
  connection: { ...connection, maxRetriesPerRequest: 1, enableOfflineQueue: false },
});
const redis = new Redis({ ...connection, maxRetriesPerRequest: 1, enableOfflineQueue: false });
redis.on('error', () => {
  queueHealthy = false;
});
let aiStatus = 'disabled',
  queueHealthy = false,
  stopping = false,
  ticking = false,
  lastTick = 0;
const log = (event: string) =>
  console.log(JSON.stringify({ event, workerId, time: new Date().toISOString() }));
queue.on('error', () => {
  queueHealthy = false;
});
function renderPdf(input: { profile: unknown; content: unknown }): Promise<Buffer> {
  return new Promise((resolveResult, reject) => {
    const child = fork(resolve(__dirname, 'task-child.js'), [], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      execArgv: [],
      env: childEnvironment(),
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(
        new OperationError(
          'TASK_TIMEOUT',
          'Isolated operation exceeded its execution deadline.',
          true,
        ),
      );
    }, 12000);
    child.once('message', (message: { pdf?: string }) => {
      clearTimeout(timer);
      if (message.pdf) resolveResult(Buffer.from(message.pdf, 'base64'));
      else reject(new OperationError('INVALID_INPUT', 'Document input failed validation.'));
    });
    child.once('error', () => {
      clearTimeout(timer);
      reject(new OperationError('PROCESS_FAILED', 'Isolated task process could not start.', true));
    });
    child.once('exit', () => {
      clearTimeout(timer);
      reject(
        new OperationError('PROCESS_FAILED', 'Isolated task process exited unexpectedly.', true),
      );
    });
    child.send(input);
  });
}
async function runAi(
  run: OperationRun & { kind: AiTaskId },
  attemptId: string,
  signal: AbortSignal,
) {
  if (run.kind === 'resume.tailor')
    await resumes.assertCurrent(
      run.ownerId,
      run.input as { draftId: string; revision: number; profileRevision: number },
    );
  if (run.kind === 'questions.generate') await generation.assertCurrent(run);
  if (run.kind === 'interview.turn') await mocks.assertCurrent(run);
  const [{ value: routing }, profile] = await Promise.all([
    appSettings.get(run.ownerId, 'ai.routing'),
    resumes.profile(run.ownerId),
  ]);
  if (run.kind === 'letter.draft')
    await assertLetterCurrent(db, run.ownerId, run.input, profile?.revision);
  const { output, details } = await runAiTask(aiTasks[run.kind] as AiTask, run.input, {
    route: routeFor(routing, run.kind, defaultProvider),
    fallbackRule: routing.fallbackRule,
    chosenFallback: (run.details as RetryChoice).fallback,
    contacts: (profile?.content ?? {}) as Contacts,
    providers,
    signal,
  });
  try {
    if (run.kind === 'questions.generate')
      await generation.finish(
        run,
        attemptId,
        output as { questions: GeneratedQuestion[] },
        details,
      );
    else if (run.kind === 'interview.turn')
      await mocks.addTurn(run, attemptId, output as InterviewTurn, details);
    else
      await operations.finish(
        run.id,
        attemptId,
        output as Prisma.InputJsonValue,
        details as unknown as Prisma.InputJsonValue,
      );
  } catch {
    // The request is spent. Only the owner may decide to spend another one.
    throw new AiError('AI_FAILED');
  }
}
const worker = new Worker(
  'jobhunt-operations',
  async (job) => {
    const claim = await operations.claim(job.data.runId, job.data.generation, workerId);
    if (!claim) return;
    const { run, attempt } = claim;
    const controller = new AbortController();
    active.add(controller);
    const timer = setInterval(() => {
      operations.heartbeat(run.id, attempt.id).then(
        (current) => {
          if (!current) controller.abort();
        },
        () => log('attempt_heartbeat_failed'),
      );
    }, 5000);
    try {
      if (run.kind === 'backup.daily') {
        await runBackup(run, appSettings, controller.signal);
        await operations.finish(run.id, attempt.id, { verified: true });
      } else if (run.kind === 'notification.test') {
        await notifications.test(run.ownerId);
        await operations.finish(run.id, attempt.id, { shown: true });
      } else if (run.kind === feedCheck) {
        await feed.run(run, attempt.id, controller.signal);
      } else if (run.kind === connectionCheck) {
        const { model } = run.input as { model: string };
        await checkConnection(run.targetId as ProviderId, model, controller.signal);
        await operations.finish(run.id, attempt.id, { ready: true });
      } else if (run.kind === 'diagnostic') {
        const { scenario } = run.input as { scenario: string };
        if (scenario === 'slow') await new Promise((r) => setTimeout(r, 10000));
        if (scenario === 'permanent')
          throw new OperationError(
            'DIAGNOSTIC_PERMANENT',
            'Synthetic permanent failure; automatic retry is disabled.',
          );
        if (
          (scenario === 'transient' && attempt.number === 1) ||
          (scenario === 'exhausted' && attempt.number <= 3)
        )
          throw new OperationError(
            'DIAGNOSTIC_TRANSIENT',
            'Synthetic transient failure; inspect attempt history and retry.',
            true,
          );
        await operations.finish(run.id, attempt.id, {
          message: 'Synthetic worker diagnostic completed.',
        });
      } else if (run.kind === 'pdf_publish') {
        const input = run.input as { draftId: string; revision: number; applicationId?: string };
        const draft = await resumes.draft(run.ownerId, input.draftId);
        if (draft.revision !== input.revision)
          throw new OperationError(
            'STALE_INPUT',
            'Draft changed while the export was queued. Review and publish again.',
          );
        if (draft.updates)
          throw new OperationError(
            'STALE_INPUT',
            'Profile changed. Review the updates in this draft.',
          );
        if (draft.issues.length)
          throw new OperationError('INVALID_INPUT', 'Resolve unverified facts before publishing.');
        const buffer = await renderPdf({
          profile: draft.profileSnapshot,
          content: draft.content,
        });
        await resumes.publish(
          run.ownerId,
          input.draftId,
          { revision: input.revision, approved: true },
          {
            runId: run.id,
            attemptId: attempt.id,
            buffer,
            applicationId: input.applicationId,
          },
        );
      } else if (isAiTask(run.kind)) {
        await runAi({ ...run, kind: run.kind }, attempt.id, controller.signal);
      } else throw new OperationError('UNKNOWN_TASK', 'Unknown operation kind.');
    } catch (error) {
      const safe = controller.signal.aborted
        ? workerInterrupted()
        : error instanceof OperationError
          ? error
          : error instanceof ReadbackError
            ? new OperationError('PDF_READBACK', error.message)
            : error instanceof HttpException && error.getStatus() === 400
              ? new OperationError(
                  'INVALID_INPUT',
                  'Document validation failed. Review the saved draft.',
                )
              : error instanceof Error && /changed|lease/.test(error.message)
                ? new OperationError(
                    'STALE_INPUT',
                    'Profile, draft or operation lease changed; review the current draft.',
                  )
                : new OperationError(
                    'EXECUTION_FAILED',
                    'Execution failed. Check worker service health and retry.',
                    true,
                  );
      const waits = safe.code === 'AI_LIMIT' && (run.details as RetryChoice).later;
      const again = waits ? new Date(Date.now() + limitPause) : undefined;
      await operations.fail(run.id, attempt.id, safe, false, again);
    } finally {
      clearInterval(timer);
      active.delete(controller);
    }
  },
  { connection, concurrency: 2, lockDuration: 30000, stalledInterval: 10000, maxStalledCount: 2 },
);
worker.on('error', () => log('queue_connection_failed'));
let checkProvidersAt = 0,
  checkScheduleAt = 0,
  checkNotificationsAt = 0;
async function tick() {
  if (ticking || stopping) return;
  ticking = true;
  try {
    await operations.recover();
    if (!testRun && Date.now() >= checkScheduleAt) {
      checkScheduleAt = Date.now() + 60000;
      await scheduleBackup(localOwner, appSettings, operations).catch(() =>
        log('backup_schedule_failed'),
      );
      await feed.schedule(localOwner).catch(() => log('feed_schedule_failed'));
    }
    if (Date.now() >= checkProvidersAt) {
      checkProvidersAt = Date.now() + 600000;
      // Starting a program takes seconds, and other work does not wait for it.
      void refreshProviders().catch(() => log('provider_check_failed'));
    }
    if (Date.now() >= checkNotificationsAt) {
      checkNotificationsAt = Date.now() + 60000;
      // Showing a message can take seconds, and other work does not wait for it.
      void notifications.run(localOwner).catch(() => log('notification_failed'));
    }
    queueHealthy = (await redis.ping()) === 'PONG';
    const pending = await db.operationRun.findMany({
      where: { status: { in: ['queued', 'retrying'] }, nextAttemptAt: { lte: new Date() } },
      take: 100,
      orderBy: { nextAttemptAt: 'asc' },
    });
    for (const run of pending) {
      const jobId = `${run.id}-${run.generation}`;
      const old = await queue.getJob(jobId);
      if (old && ['completed', 'failed'].includes(await old.getState())) await old.remove();
      await queue.add(
        run.kind,
        { runId: run.id, generation: run.generation },
        { jobId, removeOnComplete: { count: 100 }, removeOnFail: { count: 100 } },
      );
      await db.operationRun.updateMany({
        where: { id: run.id, generation: run.generation, status: { in: ['queued', 'retrying'] } },
        data: { dispatchedAt: new Date() },
      });
    }
  } catch {
    queueHealthy = false;
    log('dispatch_degraded');
  } finally {
    try {
      const available = workerAi();
      aiStatus = overallState((await appSettings.get(localOwner, 'ai.routing')).value, available);
      const state = {
        queueHealthy,
        aiStatus,
        ai: available as unknown as Prisma.InputJsonValue,
        notifications: systemSender.supported,
      };
      await db.workerHeartbeat.upsert({
        where: { id: workerId },
        create: { id: workerId, ...state },
        update: { heartbeatAt: new Date(), ...state },
      });
      lastTick = Date.now();
    } catch {
      log('worker_heartbeat_failed');
    }
    ticking = false;
  }
}
const interval = setInterval(() => void tick(), 2000);
const server = createServer((_req, res) => {
  const ready = queueHealthy && lastTick > Date.now() - 20000;
  res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: ready ? 'healthy' : 'degraded', workerId, ai: aiStatus }));
});
server.listen(settings.WORKER_HEALTH_PORT, process.env.WORKER_BIND_HOST ?? '127.0.0.1');
void tick();
log('worker_started');
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(interval);
  server.close();
  for (const controller of active) controller.abort();
  await worker.close();
  await queue.close();
  redis.disconnect();
  await db.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
