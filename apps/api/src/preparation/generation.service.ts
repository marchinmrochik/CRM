import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AiService, type AiRunView, type RetryChoice } from '../ai/ai.service';
import { aiFailures } from '../ai/errors';
import { providerIds } from '../ai/provider';
import type { AiRunDetails } from '../ai/runner';
import {
  batchSize,
  questionsGenerate,
  type GeneratedQuestion,
} from '../ai/tasks/questions-generate';
import { parse } from '../crm.service';
import { Database } from '../database';
import type {
  OperationRun,
  Prisma,
  QuestionJob,
  QuestionJobTopic,
} from '../generated/prisma/client';
import { OperationError } from '../operation-error';
import { OperationsService } from '../operations.service';
import { lockPreparation } from './owner-lock';
import { languages, levels, normalized } from './preparation.domain';
import { insertQuestions } from './questions.service';
import { withoutRepeats } from './similar-questions';

type Transaction = Prisma.TransactionClient;
type Batch = z.infer<typeof questionsGenerate.input>;
const task = questionsGenerate.id as 'questions.generate';
export const defaultCount = 15;
export const maxCount = 50;
/** Requests for a topic beyond the necessary ones, when repeats leave it short of its target. */
const extraBatches = 2;
/** The AI sees the newest questions of a topic; the check for repeats compares all of them. */
const shownQuestions = 200;
const shownLength = 120;

const jobInput = z.strictObject({
  language: z.enum(languages),
  topics: z
    .array(z.strictObject({ technologyId: z.uuid(), level: z.enum(levels) }))
    .min(1)
    .max(20)
    .refine((topics) => new Set(topics.map((t) => t.technologyId)).size === topics.length),
  /** New questions for each topic. */
  count: z.number().int().min(1).max(maxCount).default(defaultCount),
});
const resumeInput = z.strictObject({ fallback: z.enum(providerIds).nullable().default(null) });

const waiting = ['queued', 'retrying'];
const isActive = (status?: string) => status === 'running' || waiting.includes(status ?? '');
/** A job is stored as running until the owner or the last batch changes it; its run tells the rest. */
function stateOf(job: QuestionJob, run: AiRunView | null) {
  if (job.state === 'running') return isActive(run?.status) ? 'running' : 'paused';
  if (job.state === 'paused') return isActive(run?.status) ? 'pausing' : 'paused';
  return job.state;
}
const obsolete = () =>
  new OperationError('STALE_INPUT', 'This preparation of questions was stopped or continued anew.');

/**
 * Prepares questions with AI in small batches. Every batch is one operation run. Its questions,
 * the progress of the job and the next batch are written together with the end of the run, so a
 * finished batch is neither lost nor repeated.
 */
@Injectable()
export class GenerationService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OperationsService) private readonly operations: OperationsService,
    @Inject(AiService) private readonly ai: AiService,
  ) {}
  /** The newest job, finished or not. */
  async latest(ownerId: string) {
    const job = await this.db.questionJob.findFirst({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      include: { topics: { orderBy: { position: 'asc' } } },
    });
    return { job: job && (await this.view(job)) };
  }
  async start(ownerId: string, body: unknown) {
    const { language, topics, count } = parse(jobInput, body);
    await this.ai.assertReady(ownerId, task);
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      if (await tx.questionJob.count({ where: { ownerId, state: { in: ['running', 'paused'] } } }))
        throw new ConflictException(
          'Questions are already being prepared. Continue or cancel that first.',
        );
      const ids = topics.map((topic) => topic.technologyId);
      if ((await tx.technology.count({ where: { ownerId, id: { in: ids } } })) !== ids.length)
        throw new BadRequestException('A chosen technology is no longer available.');
      const job = await tx.questionJob.create({
        data: {
          ownerId,
          language,
          topics: {
            create: topics.map((topic, position) => ({ ...topic, position, target: count })),
          },
        },
      });
      await this.startBatch(tx, job);
    });
    return this.latest(ownerId);
  }
  /** A batch that is already with the AI is finished and saved; a waiting one is withdrawn. */
  async pause(ownerId: string, id: string) {
    await this.change(ownerId, id, async (tx, job, run) => {
      if (run && waiting.includes(run.status)) await this.operations.cancel(ownerId, run.id, tx);
      await tx.questionJob.update({ where: { id: job.id }, data: { state: 'paused' } });
    });
    return this.latest(ownerId);
  }
  /** Continues after a pause or a failure. `fallback` is used for the rest of the job. */
  async resume(ownerId: string, id: string, body: unknown) {
    const { fallback } = parse(resumeInput, body);
    const job = await this.find(this.db, ownerId, id);
    const failed = job.runId ? await this.ai.get(ownerId, job.runId) : null;
    if (fallback && fallback !== failed?.fallback?.id)
      throw new ConflictException({
        code: 'AI_FALLBACK_CHANGED',
        message: aiFailures.AI_FALLBACK_CHANGED.message,
      });
    await this.ai.assertReady(ownerId, task);
    await this.change(ownerId, id, async (tx, current, run) => {
      if (isActive(run?.status))
        await tx.questionJob.update({ where: { id }, data: { state: 'running' } });
      else {
        const data = { state: 'running' as const, fallback };
        await this.startBatch(tx, { ...current, ...data });
      }
    });
    return this.latest(ownerId);
  }
  /** Questions of finished batches stay. */
  async cancel(ownerId: string, id: string) {
    await this.change(ownerId, id, async (tx, job, run) => {
      if (run && isActive(run.status)) await this.operations.cancel(ownerId, run.id, tx);
      await tx.questionJob.update({
        where: { id: job.id },
        data: { state: 'cancelled', completedAt: new Date() },
      });
    });
    return this.latest(ownerId);
  }

  /** For the worker: no request is spent on a run that its job no longer waits for. */
  async assertCurrent(run: OperationRun) {
    if (!(await this.waitingJob(this.db, run))) throw obsolete();
  }
  /** For the worker: ends a run, saves its new questions as drafts and starts the next batch. */
  async finish(
    run: OperationRun,
    attemptId: string,
    output: { questions: GeneratedQuestion[] },
    details: AiRunDetails,
  ) {
    await this.db.$transaction(
      async (tx) => {
        await lockPreparation(tx, run.ownerId);
        const ended = await this.operations.finish(
          run.id,
          attemptId,
          output,
          details as unknown as Prisma.InputJsonValue,
          tx,
        );
        const job = ended && (await this.waitingJob(tx, run));
        if (!job) return;
        const batch = questionsGenerate.input.parse(run.input);
        const topic = job.topics.find((item) => item.technologyId === batch.technologyId);
        if (topic) await this.save(tx, job, topic, batch, output.questions);
        const left = await tx.questionJobTopic.count({ where: { jobId: job.id, finished: false } });
        if (job.state === 'running' || !left) await this.startBatch(tx, job);
      },
      { timeout: 30000 },
    );
  }
  private async save(
    tx: Transaction,
    job: QuestionJob,
    topic: QuestionJobTopic,
    { topic: name, level, language }: Batch,
    questions: GeneratedQuestion[],
  ) {
    const { technologyId } = topic;
    const [technology, known] = await Promise.all([
      tx.technology.findUniqueOrThrow({ where: { id: technologyId } }),
      tx.questionVariant.findMany({
        where: { question: { ownerId: job.ownerId, technologyId, language } },
        select: { text: true },
      }),
    ]);
    const { fresh, repeated } = withoutRepeats(
      questions,
      known.map((wording) => wording.text),
      [name, technology.nameEn, technology.nameRu, technology.nameUk],
    );
    await insertQuestions(
      tx,
      job.ownerId,
      'ai',
      fresh.map(({ wordings, keyPoints }) => ({
        id: randomUUID(),
        technologyId,
        level,
        language,
        state: 'draft',
        wordings,
        keyPoints,
        sourceUrl: null,
      })),
    );
    const created = topic.created + fresh.length;
    const batches = topic.batches + 1;
    const subtopics = [...topic.subtopics, ...fresh.map((question) => question.subtopic)];
    await tx.questionJobTopic.update({
      where: { jobId_technologyId: { jobId: job.id, technologyId } },
      data: {
        created,
        batches,
        repeated: { increment: repeated },
        // Nothing new means that asking again would only repeat what is known.
        finished:
          created >= topic.target ||
          !fresh.length ||
          batches >= Math.ceil(topic.target / batchSize) + extraBatches,
        subtopics: [
          ...new Map(subtopics.filter(Boolean).map((item) => [normalized(item), item])).values(),
        ],
      },
    });
  }
  /** Topics take turns, so a job that stops early leaves something for each of them. */
  private async startBatch(tx: Transaction, job: QuestionJob) {
    const topic = await tx.questionJobTopic.findFirst({
      where: { jobId: job.id, finished: false },
      orderBy: [{ batches: 'asc' }, { position: 'asc' }],
      include: { technology: true },
    });
    if (!topic) {
      await tx.questionJob.update({
        where: { id: job.id },
        data: { state: 'finished', completedAt: new Date() },
      });
      return;
    }
    const known = await tx.question.findMany({
      where: { ownerId: job.ownerId, technologyId: topic.technologyId, language: job.language },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: shownQuestions,
      select: { variants: { orderBy: { position: 'asc' }, take: 1, select: { text: true } } },
    });
    const input: Batch = {
      technologyId: topic.technologyId,
      topic: topic.technology.nameEn,
      level: topic.level,
      language: job.language,
      count: Math.min(batchSize, topic.target - topic.created),
      covered: topic.subtopics,
      existing: known.flatMap(({ variants }) => variants.map(({ text }) => shortForm(text))),
    };
    const id = randomUUID();
    await tx.operationRun.create({
      data: {
        id,
        ownerId: job.ownerId,
        kind: task,
        targetId: job.id,
        requestKey: `${task}:${id}`,
        input,
        details: (job.fallback ? { fallback: job.fallback } : {}) as RetryChoice as object,
        nextRequestedBy: job.ownerId,
      },
    });
    await tx.questionJob.update({
      where: { id: job.id },
      data: { state: 'running', runId: id, fallback: job.fallback },
    });
  }
  private async change(
    ownerId: string,
    id: string,
    work: (tx: Transaction, job: QuestionJob, run: OperationRun | null) => Promise<void>,
  ) {
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const job = await this.find(tx, ownerId, id);
      if (job.state === 'finished' || job.state === 'cancelled')
        throw new ConflictException('This preparation of questions has already ended.');
      // The worker cannot take or end the run until this change is written.
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${job.runId} FOR UPDATE`;
      const run = job.runId ? await tx.operationRun.findUnique({ where: { id: job.runId } }) : null;
      await work(tx, job, run);
    });
  }
  private async find(db: Transaction, ownerId: string, id: string) {
    const job = await db.questionJob.findFirst({ where: { id, ownerId } });
    if (!job) throw new NotFoundException('This preparation of questions was not found.');
    return job;
  }
  private waitingJob(db: Transaction, run: OperationRun) {
    return db.questionJob.findFirst({
      where: { ownerId: run.ownerId, runId: run.id, state: { in: ['running', 'paused'] } },
      include: { topics: true },
    });
  }
  private async view(job: QuestionJob & { topics: QuestionJobTopic[] }) {
    const run = job.runId ? await this.ai.get(job.ownerId, job.runId) : null;
    const state = stateOf(job, run);
    return {
      id: job.id,
      state,
      language: job.language,
      topics: job.topics.map(
        ({ technologyId, level, target, created, repeated, finished, subtopics }) => ({
          technologyId,
          level,
          target,
          created,
          repeated,
          finished,
          subtopics,
        }),
      ),
      /** Why the job stopped by itself. */
      message: state === 'paused' ? (run?.message ?? null) : null,
      /** Offered when another provider may continue. */
      fallback: state === 'paused' ? (run?.fallback ?? null) : null,
      createdAt: job.createdAt,
    };
  }
}
const shortForm = (text: string) =>
  text.length > shownLength ? `${[...text].slice(0, shownLength).join('')}…` : text;
