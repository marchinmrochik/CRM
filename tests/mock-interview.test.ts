import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AiService } from '../apps/api/src/ai/ai.service';
import type { AiError } from '../apps/api/src/ai/errors';
import { providers, workerAi } from '../apps/api/src/ai/providers';
import { runAiTask } from '../apps/api/src/ai/runner';
import { interviewReport } from '../apps/api/src/ai/tasks/interview-report';
import { interviewTurn, type InterviewTurn } from '../apps/api/src/ai/tasks/interview-turn';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import type { Prisma } from '../apps/api/src/generated/prisma/client';
import { OperationsService } from '../apps/api/src/operations.service';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { answerSeconds, isOver, mayFollowUp } from '../apps/api/src/preparation/mock.domain';
import { MockService } from '../apps/api/src/preparation/mock.service';
import { QuestionsService } from '../apps/api/src/preparation/questions.service';
import { StudyService } from '../apps/api/src/preparation/study.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';
import { addApplication } from './synthetic';

const db = new Database();
const crm = new CrmService(db);
const operations = new OperationsService(db, new ResumeService(db, crm));
const settings = new SettingsService(db);
const ai = new AiService(operations, settings);
const study = new StudyService(db);
const mocks = new MockService(db, operations, ai, study, settings);
const questions = new QuestionsService(db);
const catalogs = new CatalogService(db);
const owner = `mock-test-${randomUUID()}`;
const workerId = randomUUID();
let react = '';
let git = '';
let vacancyId = '';

const input = (change: object = {}) => ({
  mode: 'ai',
  technologyIds: [react, git],
  level: 'middle',
  language: 'en',
  questions: 3,
  minutes: 30,
  ...change,
});
async function route(provider: string, model = '') {
  const { version } = await settings.get(owner, 'ai.routing');
  await settings.update(owner, 'ai.routing', { version, value: { all: { provider, model } } });
}
const waitingRun = (id: string, kind = 'interview.turn') =>
  db.operationRun.findFirstOrThrow({
    where: { ownerId: owner, targetId: id, kind, status: 'queued' },
  });
const options = {
  route: { provider: 'fake' as const, model: '', fallback: null },
  fallbackRule: 'ask' as const,
  contacts: {},
  providers,
  signal: new AbortController().signal,
};
/** What the worker does with the request for one question. */
async function ask(id: string, change: Partial<InterviewTurn> = {}) {
  const run = await waitingRun(id);
  await mocks.assertCurrent(run);
  const claim = await operations.claim(run.id, run.generation, workerId);
  const { value } = await settings.get(owner, 'ai.routing');
  try {
    const { output, details } = await runAiTask(interviewTurn, run.input, {
      ...options,
      route: { ...options.route, model: value.all?.model ?? '' },
    });
    await mocks.addTurn(run, claim!.attempt.id, { ...output, ...change }, details);
  } catch (error) {
    await operations.fail(run.id, claim!.attempt.id, error as AiError);
  }
  return mocks.get(owner, id);
}
const reply = (id: string, position: number, answer: string, now?: Date) =>
  mocks.answer(owner, id, { position, answer }, now);

beforeAll(async () => {
  await db.$connect();
  await catalogs.fill(owner);
  const { technologies } = await catalogs.catalog(owner);
  const id = (key: string) => technologies.find((item) => item.key === key)!.id;
  react = id('react');
  git = id('git');
  const application = await addApplication(db, owner, {
    company: 'Synthetic Interview Company',
    title: 'React Engineer',
    description: 'We need someone who knows accessibility.',
  });
  vacancyId = application.vacancyId;
  await db.workerHeartbeat.create({
    data: {
      id: workerId,
      aiStatus: 'configured',
      ai: workerAi() as unknown as Prisma.InputJsonValue,
    },
  });
});
beforeEach(async () => {
  await db.mockInterview.deleteMany({ where: { ownerId: owner } });
  await db.question.deleteMany({ where: { ownerId: owner } });
  await route('fake');
});
afterAll(async () => {
  const where = { ownerId: owner };
  await db.workerHeartbeat.delete({ where: { id: workerId } });
  await db.operationRun.deleteMany({ where });
  await db.mockInterview.deleteMany({ where });
  await db.question.deleteMany({ where });
  await db.studySelection.deleteMany({ where });
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.application.deleteMany({ where });
  await db.vacancy.deleteMany({ where });
  await db.company.deleteMany({ where });
  await db.setting.deleteMany({ where });
  await db.$disconnect();
});

describe('limits of an interview', () => {
  it('count questions and time, but not the time away', () => {
    const at = (seconds: number) => new Date(Date.UTC(2027, 0, 1) + seconds * 1000);
    expect(answerSeconds(at(0), at(0), at(90))).toBe(90);
    expect(answerSeconds(at(0), at(60), at(90))).toBe(30);
    expect(answerSeconds(at(0), at(0), at(86400))).toBe(900);
    expect(answerSeconds(at(10), at(0), at(5))).toBe(0);
    const limits = { questionLimit: 5, minutes: 10, spentSeconds: 0 };
    expect(isOver(limits, 4)).toBe(false);
    expect(isOver(limits, 5)).toBe(true);
    expect(isOver({ ...limits, spentSeconds: 600 }, 1)).toBe(true);
    const turns = (...list: boolean[]) => list.map((followUp) => ({ followUp }));
    expect(mayFollowUp([])).toBe(false);
    expect(mayFollowUp(turns(false, true))).toBe(true);
    expect(mayFollowUp(turns(false, true, true))).toBe(false);
  });
  it('are kept when AI ignores them', () => {
    const base = interviewTurn.input.parse({
      position: 3,
      questionLimit: 5,
      title: 'Role',
      description: '',
      level: 'junior',
      language: 'en',
      topics: ['Git'],
      mayFollowUp: false,
      turns: [{ topic: 'React', followUp: false, question: 'What is a key?', answer: 'x' }],
    });
    const output = {
      followUp: false,
      topic: 'git',
      question: 'What is a branch?',
      keyPoints: ['a'],
    };
    const check = (change: object) => interviewTurn.check!({ ...output, ...change }, base);
    expect(check({})).toMatchObject({ topic: 'Git' });
    expect(() => check({ followUp: true })).toThrow('not allowed');
    expect(() => check({ topic: 'Vue' })).toThrow('Copy the topic');
    expect(() => check({ question: ' what is a KEY? ' })).toThrow('already asked');
    expect(() => check({ keyPoints: [' '] })).toThrow('key point');
  });
});
describe('an interview with AI', () => {
  it('asks one by one, follows up, hides key points and ends at the limit', async () => {
    const { id, waiting, title } = await mocks.start(owner, input());
    expect({ waiting, title }).toEqual({ waiting: true, title: 'React, Git' });
    const first = await ask(id);
    expect(first).toMatchObject({ waiting: false, turns: [{ topic: 'React', keyPoints: [] }] });

    const answered = await reply(id, 1, 'I need a follow-up');
    expect(answered.waiting).toBe(true);
    // The answer is stored before the next question is asked for.
    const { input: sent } = await waitingRun(id);
    expect(sent).toMatchObject({ turns: [{ answer: 'I need a follow-up' }], mayFollowUp: true });
    // The same answer from a second tab changes nothing, another one is refused.
    await reply(id, 1, 'I need a follow-up');
    await expect(reply(id, 1, 'Other')).rejects.toThrow('another window');
    expect(await db.operationRun.count({ where: { targetId: id } })).toBe(2);

    expect((await ask(id)).turns[1]).toMatchObject({ followUp: true, topic: 'React' });
    await reply(id, 2, '');
    expect((await ask(id)).turns[2]).toMatchObject({ followUp: false, topic: 'Git' });
    const done = await reply(id, 3, 'strong');
    expect(done).toMatchObject({ state: 'finished', waiting: false });
    expect(done.turns.map((turn) => turn.keyPoints.length)).toEqual([2, 2, 2]);
    await expect(reply(id, 3, 'late')).rejects.toThrow('another window');
  });
  it('follows a vacancy without topics and ends when the time is over', async () => {
    const start = input({ vacancyId, technologyIds: [], questions: 20, minutes: 5 });
    const { id, title } = await mocks.start(owner, start);
    expect(title).toBe('React Engineer · Synthetic Interview Company');
    expect((await waitingRun(id)).input).toMatchObject({
      topics: ['React Engineer'],
      description: 'We need someone who knows accessibility.',
    });
    await ask(id);
    const over = await reply(id, 1, 'Long answer', new Date(Date.now() + 400000));
    expect(over).toMatchObject({ state: 'finished', turns: [{ answer: 'Long answer' }] });
    await expect(mocks.start(owner, input({ technologyIds: [] }))).rejects.toThrow('topic');
  });
  it('pauses, survives a refused request and continues from the question bank', async () => {
    const { id } = await mocks.start(owner, input());
    await ask(id);
    await mocks.pause(owner, id);
    const later = new Date(Date.now() + 3600000);
    expect((await mocks.resume(owner, id, later)).state).toBe('active');
    const { spentSeconds } = await reply(id, 1, 'Answer', new Date(later.getTime() + 60000));
    expect(spentSeconds).toBeLessThan(70);
    await route('fake', 'limit');
    expect((await ask(id)).waiting).toBe(true);

    await expect(mocks.next(owner, id, { mode: 'bank' })).resolves.toMatchObject({
      state: 'finished',
      turns: [{ answer: 'Answer' }],
    });
  });
  it('drops a question that nobody waits for any more', async () => {
    const { id } = await mocks.start(owner, input());
    const run = await waitingRun(id);
    await mocks.finish(owner, id);
    await expect(mocks.assertCurrent(run)).rejects.toThrow('no longer waits');
    expect((await operations.get(owner, run.id)).status).toBe('cancelled');
    await expect(mocks.report(owner, id)).rejects.toThrow('at least one');
    await expect(mocks.get('another-owner', id)).rejects.toThrow('not found');
    await expect(mocks.finish('another-owner', id)).rejects.toThrow('not found');
    await mocks.remove(owner, id);
    await expect(mocks.get(owner, id)).rejects.toThrow('not found');
  });
});
describe('an interview without AI', () => {
  it('uses approved questions once, the forgotten ones first', async () => {
    await route('none');
    await expect(mocks.start(owner, input({ mode: 'bank' }))).rejects.toThrow('no approved');
    expect(await db.mockInterview.count({ where: { ownerId: owner } })).toBe(0);
    const add = (wording: string, state = 'approved') =>
      questions.create(owner, {
        technologyId: react,
        level: 'middle',
        language: 'en',
        state,
        wordings: [wording],
        keyPoints: ['The idea'],
      });
    const forgotten = await add('What is a ref?');
    await add('What is a key?');
    await add('What is a portal?', 'draft');
    await db.questionReview.create({
      data: {
        questionId: forgotten.id,
        ownerId: owner,
        stability: 1,
        difficulty: 5,
        introducedOn: new Date('2027-01-01'),
        lastOn: new Date('2027-01-01'),
        dueOn: new Date('2027-05-01'),
        repetitions: 1,
        lastGrade: 'forgot',
        lastWording: 'What is a ref?',
      },
    });
    const { id, turns } = await mocks.start(owner, input({ mode: 'bank' }));
    expect(turns.map((turn) => turn.question)).toEqual(['What is a ref?']);
    expect((await reply(id, 1, 'A')).turns[1].question).toBe('What is a key?');
    expect(await reply(id, 2, 'B')).toMatchObject({ state: 'finished' });

    const now = new Date('2027-02-01T12:00:00Z');
    expect(await mocks.addToStudy(owner, id, { positions: [1] }, now)).toMatchObject({ again: 1 });
    const review = await db.questionReview.findUnique({ where: { questionId: forgotten.id } });
    expect(review?.dueOn).toEqual(new Date('2027-02-02'));
  });
});
describe('the review', () => {
  const finished = async () => {
    const { id } = await mocks.start(owner, input({ questions: 3 }));
    for (const [index, answer] of ['strong', 'weak', ''].entries()) {
      await ask(id);
      await reply(id, index + 1, answer);
    }
    return id;
  };
  it('can be repeated after a failure and adds chosen questions once', async () => {
    const id = await finished();
    const failed = await mocks.report(owner, id);
    const lost = await operations.claim(failed.id, 0, workerId);
    await operations.fail(failed.id, lost!.attempt.id, {
      code: 'AI_LIMIT',
      message: 'limit',
      retryable: false,
    } as never);
    const again = await mocks.report(owner, id);
    expect(again.id).not.toBe(failed.id);
    const run = await operations.get(owner, again.id);
    const claim = await operations.claim(run.id, run.generation, workerId);
    const { output } = await runAiTask(interviewReport, run.input, options);
    await operations.finish(run.id, claim!.attempt.id, output as unknown as Prisma.InputJsonValue);
    expect(output.turns.map(({ grade, missed, repeat }) => ({ grade, missed, repeat }))).toEqual([
      { grade: 'good', missed: [], repeat: false },
      { grade: 'hard', missed: [2], repeat: true },
      { grade: 'forgot', missed: [1, 2], repeat: true },
    ]);
    const { version } = await study.choice(owner);
    const topics = [{ technologyId: git, level: 'middle' }];
    await study.saveChoice(owner, { version, language: 'en', topics });
    expect(await mocks.addToStudy(owner, id, { positions: [1, 2] })).toEqual({
      added: 2,
      again: 0,
      similar: 0,
      outside: 1,
    });
    expect(await mocks.addToStudy(owner, id, { positions: [2] })).toMatchObject({
      added: 0,
      again: 1,
    });
    expect(await db.question.count({ where: { ownerId: owner, state: 'approved' } })).toBe(2);
  });
  it('drops statements about turns that do not exist', () => {
    const data = interviewReport.input.parse({
      title: 'Role',
      level: 'junior',
      language: 'en',
      turns: [{ position: 1, topic: 'Git', question: 'Q?', keyPoints: ['a', 'b'], answer: 'x' }],
    });
    const turn = {
      position: 1,
      grade: 'good' as const,
      strength: ' Clear. ',
      missed: [2, 2, 7],
      better: '',
      repeat: false,
    };
    const check = (turns: (typeof turn)[]) =>
      interviewReport.check!({ summary: 'Fine.', turns }, data);
    expect(check([{ ...turn, position: 9 }, turn, turn])).toEqual({
      summary: 'Fine.',
      turns: [{ ...turn, strength: 'Clear.', missed: [2], better: null }],
    });
    expect(() => check([{ ...turn, position: 9 }])).toThrow('position');
  });
});
describe('feedback on English', () => {
  it('is separate, only for interviews in English, and can be off', async () => {
    const finished = async (change: object) => {
      const { id } = await mocks.start(owner, input({ reviewEnglish: true, ...change }));
      await ask(id);
      await mocks.answer(owner, id, { position: 1, answer: 'I has a strong plan.' });
      return mocks.finish(owner, id);
    };
    const off = await finished({ reviewEnglish: false });
    await expect(mocks.reviewEnglish(owner, off.id, { explainIn: 'ru' })).rejects.toThrow();
    const russian = await finished({ language: 'ru' });
    expect(russian.reviewEnglish).toBe(false);
    const mock = await finished({});
    const run = await mocks.reviewEnglish(owner, mock.id, { explainIn: 'ru' });
    const { input: sent } = await waitingRun(mock.id, 'english.review');
    expect(run.targetId).toBe(mock.id);
    expect(sent).toMatchObject({
      explainIn: 'ru',
      answers: [{ number: 1, text: 'I has a strong plan.' }],
    });
    // The technical review neither waits for it nor reads it.
    expect((await mocks.report(owner, mock.id)).task).toBe('interview.report');
  });
});
