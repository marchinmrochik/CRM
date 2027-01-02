import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Database } from './database';
import { ResumeService } from './resume.service';
import { parse } from './crm.service';
import { OperationError } from './operation-error';
import type { Prisma } from './generated/prisma/client';

export const LEASE_MS = 30000;
export const retryDelay = (attempt: number) => Math.min(30000, 2000 * 2 ** (attempt - 1));
export const workerInterrupted = () =>
  new OperationError('WORKER_INTERRUPTED', 'Background work was interrupted.', true);
export const isAlive = <T extends { heartbeatAt: Date }>(worker: T | null): worker is T =>
  !!worker && worker.heartbeatAt.getTime() > Date.now() - 20000;
@Injectable()
export class OperationsService {
  constructor(
    @Inject(Database) public readonly db: Database,
    @Inject(ResumeService) private readonly resumes: ResumeService,
  ) {}
  /** Joins the transaction of a feature that changes its own records together with a run. */
  private within<T>(
    transaction: Prisma.TransactionClient | undefined,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return transaction ? work(transaction) : this.db.$transaction(work);
  }
  async get(ownerId: string, id: string) {
    const row = await this.db.operationRun.findFirst({
      where: { id, ownerId },
      include: { attempts: { orderBy: { number: 'asc' } } },
    });
    if (!row) throw new NotFoundException('Operation not found.');
    return row;
  }
  latest(ownerId: string, kind: string, targetId: string | null) {
    return this.db.operationRun.findFirst({
      where: { ownerId, kind, targetId },
      orderBy: { createdAt: 'desc' },
    });
  }
  list(ownerId: string, targetId?: string) {
    if (targetId) parse(z.uuid(), targetId);
    return this.db.operationRun.findMany({
      where: { ownerId, ...(targetId ? { targetId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        kind: true,
        targetId: true,
        status: true,
        attemptCount: true,
        maxAttempts: true,
        createdAt: true,
        updatedAt: true,
        nextAttemptAt: true,
        errorCode: true,
        errorReason: true,
        retryable: true,
      },
    });
  }
  async create(
    ownerId: string,
    kind: string,
    targetId: string | null,
    key: string,
    input: Prisma.InputJsonValue,
    /** A failed or cancelled run with the same key stays in history and a new one starts. */
    replaceFailed = false,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId + '-' + key}))::text`;
      const existing = await tx.operationRun.findUnique({
        where: { ownerId_requestKey: { ownerId, requestKey: key } },
      });
      if (existing) {
        const released =
          replaceFailed &&
          (await tx.operationRun.updateMany({
            where: { id: existing.id, status: { in: ['failed', 'cancelled'] } },
            data: { requestKey: `${key}-${existing.id}` },
          }));
        if (!released || !released.count) return existing;
      }
      return tx.operationRun.create({
        data: { ownerId, kind, targetId, requestKey: key, input, nextRequestedBy: ownerId },
      });
    });
  }
  async publish(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z
        .object({
          revision: z.number().int().nonnegative(),
          approved: z.literal(true),
          /** The application in preparation that gets the PDF as soon as it is ready. */
          applicationId: z.uuid().optional(),
        })
        .strict(),
      body,
    );
    const draft = await this.resumes.draft(ownerId, id);
    if (draft.revision !== data.revision)
      throw new ConflictException('Resume draft changed. Reload before retrying.');
    if (draft.updates)
      throw new ConflictException('Profile changed. Review the updates in this draft.');
    if (draft.issues.length)
      throw new BadRequestException('Resolve unverified facts before publishing.');
    const input = { draftId: id, ...data };
    return this.create(ownerId, 'pdf_publish', id, `pdf-${id}-${data.revision}`, input, true);
  }
  diagnostic(ownerId: string, body: unknown) {
    const data = parse(
      z
        .object({ scenario: z.enum(['healthy', 'transient', 'exhausted', 'permanent', 'slow']) })
        .strict(),
      body,
    );
    return this.create(ownerId, 'diagnostic', null, randomUUID(), data);
  }
  /** `details` replaces a choice made for an earlier retry, so nothing is repeated silently. */
  async retry(ownerId: string, id: string, details: Prisma.InputJsonValue = {}, at = new Date()) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
      const run = await tx.operationRun.findFirst({ where: { id, ownerId } });
      if (!run) throw new NotFoundException('Operation not found.');
      if (run.status !== 'failed' || !run.retryable || run.maxAttempts >= 30)
        throw new ConflictException('Only eligible transient failures can be retried.');
      return tx.operationRun.update({
        where: { id },
        data: {
          status: 'retrying',
          generation: { increment: 1 },
          maxAttempts: { increment: 3 },
          nextTrigger: 'manual_retry',
          nextRequestedBy: ownerId,
          nextAttemptAt: at,
          dispatchedAt: null,
          completedAt: null,
          details,
        },
      });
    });
  }
  /** The worker notices with its next heartbeat; a late result is not stored. */
  async cancel(ownerId: string, id: string, transaction?: Prisma.TransactionClient) {
    return this.within(transaction, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
      const run = await tx.operationRun.findFirst({ where: { id, ownerId } });
      if (!run) throw new NotFoundException('Operation not found.');
      if (!['queued', 'running', 'retrying'].includes(run.status))
        throw new ConflictException('This operation has already finished.');
      if (run.activeAttemptId)
        await tx.operationAttempt.update({
          where: { id: run.activeAttemptId },
          data: { status: 'cancelled', finishedAt: new Date() },
        });
      return tx.operationRun.update({
        where: { id },
        data: {
          status: 'cancelled',
          generation: { increment: 1 },
          activeAttemptId: null,
          leaseUntil: null,
          completedAt: new Date(),
          errorCode: null,
          errorReason: null,
          retryable: false,
        },
      });
    });
  }
  async claim(id: string, generation: number, workerId: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${id} FOR UPDATE`;
      const run = await tx.operationRun.findUnique({ where: { id } });
      if (
        !run ||
        !['queued', 'retrying'].includes(run.status) ||
        run.generation !== generation ||
        run.nextAttemptAt > new Date()
      )
        return null;
      const attempt = await tx.operationAttempt.create({
        data: {
          runId: id,
          number: run.attemptCount + 1,
          workerId,
          trigger: run.nextTrigger,
          requestedBy: run.nextRequestedBy,
        },
      });
      await tx.operationRun.update({
        where: { id },
        data: {
          status: 'running',
          attemptCount: { increment: 1 },
          activeAttemptId: attempt.id,
          leaseUntil: new Date(Date.now() + LEASE_MS),
        },
      });
      return { run, attempt };
    });
  }
  async heartbeat(id: string, attemptId: string) {
    const updated = await this.db.operationRun.updateMany({
      where: { id, status: 'running', activeAttemptId: attemptId, leaseUntil: { gt: new Date() } },
      data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
    });
    if (updated.count)
      await this.db.operationAttempt.update({
        where: { id: attemptId },
        data: { heartbeatAt: new Date() },
      });
    return !!updated.count;
  }
  async finish(
    id: string,
    attemptId: string,
    output: Prisma.InputJsonValue,
    details?: Prisma.InputJsonValue,
    transaction?: Prisma.TransactionClient,
  ) {
    return this.within(transaction, async (tx) => {
      const changed = await tx.operationRun.updateMany({
        where: {
          id,
          status: 'running',
          activeAttemptId: attemptId,
          leaseUntil: { gt: new Date() },
        },
        data: {
          status: 'succeeded',
          output,
          details,
          leaseUntil: null,
          activeAttemptId: null,
          completedAt: new Date(),
          errorCode: null,
          errorReason: null,
          retryable: false,
        },
      });
      if (!changed.count) return false;
      await tx.operationAttempt.update({
        where: { id: attemptId },
        data: { status: 'succeeded', finishedAt: new Date() },
      });
      return true;
    });
  }
  /** With `again` the run waits until that time, whatever the kind of the failure. */
  async fail(
    id: string,
    attemptId: string,
    error: OperationError,
    expiredOnly = false,
    again?: Date,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${id} FOR UPDATE`;
      const run = await tx.operationRun.findUnique({ where: { id } });
      if (!run || run.status !== 'running' || run.activeAttemptId !== attemptId) return false;
      if (expiredOnly && run.leaseUntil && run.leaseUntil > new Date()) return false;
      const waits = again && run.maxAttempts < 30;
      const retry = waits || (error.automatic && run.attemptCount < run.maxAttempts);
      await tx.operationAttempt.update({
        where: { id: attemptId },
        data: {
          status: 'failed',
          finishedAt: new Date(),
          errorCode: error.code,
          errorReason: error.message,
          retryable: error.retryable,
        },
      });
      await tx.operationRun.update({
        where: { id },
        data: {
          status: retry ? 'retrying' : 'failed',
          generation: { increment: 1 },
          activeAttemptId: null,
          leaseUntil: null,
          dispatchedAt: null,
          errorCode: error.code,
          errorReason: error.message,
          retryable: error.retryable,
          maxAttempts: waits ? { increment: 1 } : undefined,
          nextAttemptAt: waits ? again : new Date(Date.now() + retryDelay(run.attemptCount)),
          nextTrigger: expiredOnly ? 'recovery' : 'automatic_retry',
          nextRequestedBy: 'system',
          completedAt: retry ? null : new Date(),
        },
      });
      return true;
    });
  }
  async recover() {
    const expired = await this.db.operationRun.findMany({
      where: { status: 'running', leaseUntil: { lt: new Date() } },
      take: 100,
    });
    for (const run of expired)
      if (run.activeAttemptId)
        await this.fail(run.id, run.activeAttemptId, workerInterrupted(), true);
  }
  lastWorker() {
    return this.db.workerHeartbeat.findFirst({ orderBy: { heartbeatAt: 'desc' } });
  }
  async health() {
    const worker = await this.lastWorker();
    const fresh = isAlive(worker);
    return {
      worker: fresh ? 'healthy' : 'unavailable',
      redis: fresh && worker.queueHealthy ? 'healthy' : 'unavailable',
      ai: fresh ? worker.aiStatus : 'worker_unavailable',
      workerInstance: worker?.id ?? null,
      workerStartedAt: worker?.startedAt ?? null,
      workerHeartbeatAt: worker?.heartbeatAt ?? null,
    };
  }
}
