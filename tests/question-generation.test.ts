import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AiService, type RetryChoice } from '../apps/api/src/ai/ai.service';
import type { AiError } from '../apps/api/src/ai/errors';
import { providers, workerAi } from '../apps/api/src/ai/providers';
import { routeFor } from '../apps/api/src/ai/routing';
import { runAiTask } from '../apps/api/src/ai/runner';
import { answerGrade } from '../apps/api/src/ai/tasks/answer-grade';
import {
  questionsGenerate,
  type GeneratedQuestion,
} from '../apps/api/src/ai/tasks/questions-generate';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import type { Prisma } from '../apps/api/src/generated/prisma/client';
import { OperationsService } from '../apps/api/src/operations.service';
import { AnswerCheckService } from '../apps/api/src/preparation/answer-check.service';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { GenerationService } from '../apps/api/src/preparation/generation.service';
import { PlanService } from '../apps/api/src/preparation/plan.service';
import { QuestionsService } from '../apps/api/src/preparation/questions.service';
import { StudyService } from '../apps/api/src/preparation/study.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';

const db = new Database();
const crm = new CrmService(db);
const operations = new OperationsService(db, new ResumeService(db, crm));
const settings = new SettingsService(db);
const ai = new AiService(operations, settings);
const generation = new GenerationService(db, operations, ai);
const checks = new AnswerCheckService(db, ai);
const catalogs = new CatalogService(db);
const study = new StudyService(db);
const plans = new PlanService(db, study);
const questions = new QuestionsService(db);
const owner = `generation-test-${randomUUID()}`;
const workerId = randomUUID();
const topic = { technologyId: '', level: 'middle' };
let git = '';

async function route(value: unknown) {
  const { version } = await settings.get(owner, 'ai.routing');
  await settings.update(owner, 'ai.routing', { version, value });
}
const input = (change: object = {}) => ({ language: 'en', topics: [topic], count: 10, ...change });
const job = async () => {
  const { job: found } = await generation.latest(owner);
  if (!found) throw new Error('No job');
  return found;
};
const row = () =>
  db.questionJob.findFirstOrThrow({ where: { ownerId: owner }, orderBy: { createdAt: 'desc' } });
const claimed = async (id: string) => {
  const run = await operations.get(owner, id);
  await generation.assertCurrent(run);
  const claim = await operations.claim(id, run.generation, randomUUID());
  return { run, attempt: claim!.attempt.id };
};
/** What the worker does with one batch. `answer` replaces the prepared one. */
async function batch(answer?: GeneratedQuestion[]) {
  const { run, attempt } = await claimed((await row()).runId!);
  const { value } = await settings.get(owner, 'ai.routing');
  try {
    const { output, details } = await runAiTask(questionsGenerate, run.input, {
      route: routeFor(value, 'questions.generate', 'none'),
      fallbackRule: value.fallbackRule,
      chosenFallback: (run.details as RetryChoice).fallback,
      contacts: {},
      providers,
      signal: new AbortController().signal,
    });
    await generation.finish(run, attempt, answer ? { questions: answer } : output, details);
  } catch (error) {
    await operations.fail(run.id, attempt, error as AiError);
  }
}
const drafts = () => db.question.count({ where: { ownerId: owner, state: 'draft', origin: 'ai' } });

beforeAll(async () => {
  await db.$connect();
  await catalogs.fill(owner);
  const { technologies } = await catalogs.catalog(owner);
  topic.technologyId = technologies.find((item) => item.key === 'react')!.id;
  git = technologies.find((item) => item.key === 'git')!.id;
  await db.workerHeartbeat.create({
    data: {
      id: workerId,
      aiStatus: 'configured',
      ai: workerAi() as unknown as Prisma.InputJsonValue,
    },
  });
});
beforeEach(async () => {
  await db.questionJob.deleteMany({ where: { ownerId: owner } });
  await db.question.deleteMany({ where: { ownerId: owner } });
  await route({ all: { provider: 'fake' } });
});
afterAll(async () => {
  const where = { ownerId: owner };
  await db.workerHeartbeat.delete({ where: { id: workerId } });
  await db.operationRun.deleteMany({ where });
  await db.questionJob.deleteMany({ where });
  await db.studyPlan.deleteMany({ where });
  await db.question.deleteMany({ where });
  await db.studySelection.deleteMany({ where });
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.setting.deleteMany({ where });
  await db.$disconnect();
});

describe('questions prepared with AI', () => {
  it('arrive in batches as drafts, take turns between topics and stop at the target', async () => {
    await generation.start(
      owner,
      input({ topics: [topic, { technologyId: git, level: 'junior' }] }),
    );
    await expect(generation.start(owner, input())).rejects.toThrow('already being prepared');
    await batch();
    expect((await job()).topics.map((item) => item.created)).toEqual([5, 0]);
    await batch();
    expect((await job()).topics.map((item) => item.created)).toEqual([5, 5]);
    await batch();
    await batch();
    expect(await job()).toMatchObject({
      state: 'finished',
      topics: [
        { target: 10, created: 10, repeated: 0, finished: true },
        { target: 10, created: 10, finished: true },
      ],
    });
    expect(await drafts()).toBe(20);
    expect(await db.question.count({ where: { ownerId: owner, state: 'approved' } })).toBe(0);
  });
  it('keep finished batches through a pause and a restart, and repeat none', async () => {
    await generation.start(owner, input());
    await batch();
    const { runId } = await row();
    await generation.pause(owner, (await job()).id);
    expect((await job()).state).toBe('paused');
    // The withdrawn run is never sent, also when the worker took its message before the pause.
    const { generation: message } = await operations.get(owner, runId!);
    expect(await operations.claim(runId!, message, workerId)).toBeNull();
    expect(await drafts()).toBe(5);
    await generation.resume(owner, (await job()).id, {});
    await batch();
    expect(await job()).toMatchObject({ state: 'finished', topics: [{ created: 10 }] });
    expect(await drafts()).toBe(10);
  });
  it('save a batch that was already with AI when the owner paused', async () => {
    await generation.start(owner, input());
    const { run, attempt } = await claimed((await row()).runId!);
    await generation.pause(owner, (await job()).id);
    expect((await job()).state).toBe('pausing');
    const output = {
      questions: [{ subtopic: 'Hooks', wordings: ['What is a hook?'], keyPoints: ['State'] }],
    };
    await generation.finish(run, attempt, output, {} as never);
    expect(await job()).toMatchObject({ state: 'paused', topics: [{ created: 1 }] });
    expect(await db.operationRun.count({ where: { targetId: run.targetId } })).toBe(1);
  });
  it('wait after a usage limit and continue with the other provider only on request', async () => {
    await generation.start(owner, input());
    await batch();
    await route({ all: { provider: 'fake', model: 'limit' } });
    await batch();
    const stopped = await job();
    expect(stopped).toMatchObject({ state: 'paused', topics: [{ created: 5 }], fallback: null });
    expect(stopped.message).toMatch(/limit/i);
    await expect(
      generation.resume(owner, stopped.id, { fallback: 'openai-api' }),
    ).rejects.toThrow();
    await route({ all: { provider: 'fake' } });
    await generation.resume(owner, stopped.id, {});
    await batch();
    expect(await job()).toMatchObject({ state: 'finished', message: null });
  });
  it('leave out repeats in other words and end when nothing new comes', async () => {
    await questions.create(owner, {
      ...topic,
      language: 'en',
      state: 'approved',
      wordings: ['How do React hooks keep state between renders?'],
      keyPoints: ['The idea'],
    });
    await generation.start(owner, input());
    const same = {
      subtopic: 'Hooks',
      wordings: ['Explain how a hook keeps state between renders in React.'],
      keyPoints: ['The idea'],
    };
    const other = { ...same, subtopic: 'Context', wordings: ['When is context a poor choice?'] };
    await batch([same, other, { ...other, wordings: ['When would context be a poor choice?'] }]);
    expect((await job()).topics[0]).toMatchObject({ created: 1, repeated: 2, finished: false });
    await batch([same]);
    expect(await job()).toMatchObject({
      state: 'finished',
      topics: [{ created: 1, repeated: 3, subtopics: ['Context'] }],
    });
  });
  it('stay after a cancel, which ends the job for good', async () => {
    await generation.start(owner, input());
    await batch();
    const { id } = await job();
    await generation.cancel(owner, id);
    expect(await job()).toMatchObject({ state: 'cancelled' });
    expect(await drafts()).toBe(5);
    await expect(generation.resume(owner, id, {})).rejects.toThrow('already ended');
    await expect(generation.pause('another-owner', id)).rejects.toThrow('not found');
  });
  it('are not started without AI', async () => {
    await route({ all: { provider: 'none' } });
    await expect(generation.start(owner, input())).rejects.toThrow();
    expect((await generation.latest(owner)).job).toBeNull();
  });
});

describe('an answer checked with AI', () => {
  const now = new Date('2027-01-02T10:00:00Z');
  const shown = async () => {
    const { next } = await plans.session(owner, now);
    if (!next) throw new Error('No question');
    return { questionId: next.id, version: next.version, repetition: next.repetition };
  };
  beforeEach(async () => {
    await db.studyPlan.deleteMany({ where: { ownerId: owner } });
    await questions.create(owner, {
      ...topic,
      language: 'en',
      state: 'approved',
      wordings: ['What is a key?'],
      keyPoints: ['Identity', 'Stable between renders'],
    });
    const { version } = await study.choice(owner);
    await study.saveChoice(owner, { version, language: 'en', topics: [topic] });
    await plans.save(
      owner,
      {
        version: 0,
        targetDate: '2027-01-20',
        minutesPerDay: 15,
        minutesPerQuestion: 3,
        questions: 5,
        timezone: 'UTC',
      },
      now,
    );
  });
  const finishCheck = async (id: string) => {
    const run = await operations.get(owner, id);
    const claim = await operations.claim(id, run.generation, randomUUID());
    const { output } = await runAiTask(answerGrade, run.input, {
      route: { provider: 'fake', model: '', fallback: null },
      fallbackRule: 'ask',
      contacts: {},
      providers,
      signal: new AbortController().signal,
    });
    await operations.finish(id, claim!.attempt.id, output as unknown as Prisma.InputJsonValue);
  };
  it('is saved before the check and records nothing until the owner chooses', async () => {
    const question = await shown();
    await expect(checks.check(owner, { ...question, answer: ' ' })).rejects.toThrow('Write');
    const run = await checks.check(owner, { ...question, answer: 'It names an item.' });
    expect((await plans.session(owner, now)).next?.answer).toBe('It names an item.');
    await finishCheck(run.id);
    expect(await db.answerAttempt.count({ where: { ownerId: owner } })).toBe(0);

    const answered = { ...question, answer: 'It names an item.', grade: 'hard', checkId: run.id };
    await plans.answer(owner, answered, now);
    expect(await db.answerAttempt.findFirst({ where: { ownerId: owner } })).toMatchObject({
      grade: 'hard',
      gradedBy: 'ai',
      missed: ['Stable between renders'],
    });
    const { plan } = await plans.plan(owner, now);
    expect(plan?.weak.topics).toEqual([
      { technologyId: topic.technologyId, questions: 1, missed: 1 },
    ]);
  });
  it('leaves the last word to the owner and ignores a check of another text', async () => {
    const question = await shown();
    const run = await checks.check(owner, { ...question, answer: 'First text' });
    await finishCheck(run.id);
    await plans.answer(
      owner,
      { ...question, answer: 'Another text', grade: 'good', checkId: run.id },
      now,
    );
    expect(await db.answerAttempt.findFirst({ where: { ownerId: owner } })).toMatchObject({
      grade: 'good',
      gradedBy: 'owner',
      missed: [],
    });
  });
});
