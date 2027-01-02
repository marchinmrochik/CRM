import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Database } from '../apps/api/src/database';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { PlanService } from '../apps/api/src/preparation/plan.service';
import { QuestionsService } from '../apps/api/src/preparation/questions.service';
import { StudyService } from '../apps/api/src/preparation/study.service';
import { addApplication } from './synthetic';

const db = new Database();
const catalogs = new CatalogService(db);
const studies = new StudyService(db);
const questions = new QuestionsService(db);
const plans = new PlanService(db, studies);
const owner = `integration-${randomUUID()}`;
const stranger = `integration-${randomUUID()}`;
/** Noon in Kyiv, a number of days after 1 January 2027. */
const at = (day: number) => new Date(Date.UTC(2027, 0, 1 + day, 10));
const input = (change: object = {}) => ({
  version: 0,
  targetDate: '2027-01-11',
  minutesPerDay: 12,
  minutesPerQuestion: 3,
  questions: 8,
  timezone: 'Europe/Kyiv',
  ...change,
});
const preview = (change: object) => {
  const values: Record<string, unknown> = input(change);
  delete values.version;
  return values;
};
let react = '';
let git = '';
const add = (wordings: string[], technologyId = react) =>
  questions.create(owner, {
    technologyId,
    level: 'middle',
    language: 'en',
    state: 'approved',
    wordings,
    keyPoints: ['The idea'],
  });
const next = async (now: Date) => {
  const session = await plans.session(owner, now);
  if (!session.next) throw new Error('No question');
  return session.next;
};
const grade = async (now: Date, value: string, answer = '') => {
  const question = await next(now);
  const { id, version, repetition } = question;
  const result = await plans.answer(
    owner,
    { questionId: id, version, repetition, answer, grade: value },
    now,
  );
  return { question, ...result };
};
const saved = async (now: Date) => {
  const { plan } = await plans.plan(owner, now);
  if (!plan) throw new Error('No plan');
  return plan;
};

beforeAll(async () => {
  await db.$connect();
  await catalogs.fill(owner);
  await catalogs.fill(stranger);
  const { technologies } = await catalogs.catalog(owner);
  const id = (key: string) => technologies.find((item) => item.key === key)?.id ?? '';
  react = id('react');
  git = id('git');
});
afterAll(async () => {
  const where = { ownerId: { in: [owner, stranger] } };
  await db.studyPlan.deleteMany({ where });
  await db.question.deleteMany({ where });
  await db.studySelection.deleteMany({ where });
  await db.application.deleteMany({ where });
  await db.vacancy.deleteMany({ where });
  await db.company.deleteMany({ where });
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.$disconnect();
});
describe('study plan', () => {
  it('needs topics and a date after today in the time zone of the owner', async () => {
    expect(await plans.plan(owner, at(0))).toEqual({
      available: 0,
      drafts: 0,
      learned: 0,
      plan: null,
    });
    expect(await plans.session(owner, at(0))).toEqual({ status: 'none', next: null });
    await expect(plans.save(owner, input(), at(0))).rejects.toThrow('Choose topics');
    await studies.saveChoice(owner, {
      version: 0,
      language: 'en',
      topics: [
        { technologyId: react, level: 'middle' },
        { technologyId: git, level: 'middle' },
      ],
    });
    // 1 January in UTC is already 2 January in Kyiv.
    const evening = new Date('2027-01-01T22:30:00Z');
    const tomorrow = input({ targetDate: '2027-01-02' });
    await expect(plans.preview(owner, preview(tomorrow), evening)).rejects.toThrow('after today');
    await expect(plans.save(owner, tomorrow, evening)).rejects.toThrow('after today');
    await expect(plans.save(owner, input({ targetDate: '2026-12-31' }), at(0))).rejects.toThrow(
      'after today',
    );
    await expect(plans.save(owner, input({ targetDate: '2029-06-01' }), at(0))).rejects.toThrow(
      'two years',
    );
    await expect(plans.save(owner, input({ timezone: 'Nowhere' }), at(0))).rejects.toThrow(
      'highlighted',
    );
    expect(
      await plans.preview(owner, preview({ ...tomorrow, timezone: 'UTC' }), evening),
    ).toMatchObject({
      daysLeft: 1,
      repetitionDays: 0,
      newPerDay: 8,
      fits: false,
    });
    expect((await plans.plan(owner, evening)).plan).toBeNull();
  });
  it('is saved once and takes in questions that are added later', async () => {
    const results = await Promise.allSettled([
      plans.save(owner, input(), at(0)),
      plans.save(owner, input(), at(0)),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await saved(at(0))).toMatchObject({
      version: 1,
      status: 'active',
      targetDate: '2027-01-11',
      missing: 8,
      schedule: { daysLeft: 10, phase: 'new', lastNewDay: '2027-01-08', newPerDay: 1, fits: true },
      work: { answered: 0, reviews: 0, fresh: 0 },
    });
    expect((await plans.session(owner, at(0))).next).toBeNull();
    await add(['React one?', 'React two?', 'React three?']);
    await add(['Hooks one?', 'Hooks two?']);
    await add(['Git one?'], git);
    await questions.create(owner, {
      technologyId: git,
      level: 'middle',
      language: 'en',
      wordings: ['A draft?'],
      keyPoints: ['The idea'],
    });
    expect(await saved(at(0))).toMatchObject({ missing: 5, work: { fresh: 1 } });
    // Nothing was learned for two days: 8 questions are left for 6 days.
    expect(await saved(at(2))).toMatchObject({ schedule: { newPerDay: 2 }, work: { fresh: 2 } });
    expect((await plans.plan(owner, at(2))).drafts).toBe(1);
    expect((await plans.plan(stranger, at(2))).plan).toBeNull();
  });
  it('records an answer once, also when it is sent twice or from a second tab', async () => {
    const question = await next(at(2));
    const answer = {
      questionId: question.id,
      version: question.version,
      repetition: question.repetition,
      answer: '  A library  ',
      grade: 'good',
    };
    await expect(plans.answer(stranger, answer, at(2))).rejects.toThrow('plan first');
    await expect(plans.answer(owner, { ...answer, grade: 'best' }, at(2))).rejects.toThrow(
      'highlighted',
    );
    await expect(plans.answer(owner, { ...answer, version: 9 }, at(2))).rejects.toThrow(
      'another window',
    );
    const results = await Promise.all([
      plans.answer(owner, answer, at(2)),
      plans.answer(owner, { ...answer, grade: 'easy' }, at(2)),
    ]);
    expect(results.map((result) => result.recorded).sort()).toEqual([false, true]);
    expect(await plans.answer(owner, answer, at(2))).toMatchObject({ recorded: false });
    const attempts = await db.answerAttempt.findMany({ where: { ownerId: owner } });
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      questionId: question.id,
      repetition: 0,
      wording: question.wording,
      answer: 'A library',
      gradedBy: 'owner',
      answeredAt: at(2),
    });
    expect(await db.questionReview.count({ where: { ownerId: owner } })).toBe(1);
    await expect(
      db.answerAttempt.create({
        data: { ...attempts[0], id: randomUUID() },
      }),
    ).rejects.toThrow();
  });
  it('takes turns between topics and finishes the day', async () => {
    const { question, session } = await grade(at(2), 'forgot');
    const first = await db.questionReview.findFirstOrThrow({
      where: { ownerId: owner, questionId: { not: question.id } },
      include: { question: true },
    });
    expect(question.technologyId).not.toBe(first.question.technologyId);
    expect(session).toMatchObject({ answered: 2, left: 0, next: null });
    expect(await saved(at(2))).toMatchObject({
      work: { answered: 2, reviews: 0, fresh: 0 },
      weak: { total: 1, questions: [{ id: question.id, grade: 'forgot' }] },
    });
    expect((await plans.plan(owner, at(2))).learned).toBe(2);
  });
  it('brings a forgotten question back the next day in another wording', async () => {
    await add(['Keys one?', 'Keys two?']);
    await add(['Refs?']);
    const seen = new Map<string, string>();
    for (let day = 3; day < 10; day++)
      for (;;) {
        const { next: question } = await plans.session(owner, at(day));
        if (!question) break;
        const wordings = (await questions.question(owner, question.id)).wordings;
        if (wordings.length > 1) expect(question.wording).not.toBe(seen.get(question.id));
        seen.set(question.id, question.wording);
        const { nextDate } = await grade(at(day), 'forgot');
        expect(nextDate).toBe(day < 9 ? `2027-01-${String(day + 2).padStart(2, '0')}` : null);
        if (day === 7) {
          const { reviews, fresh } = (await saved(at(day))).work.postponed;
          expect(reviews + fresh).toBe(1);
        }
      }
    // Half of the 12 minutes stays for new questions, so one repetition had to wait.
    expect((await saved(at(9))).schedule).toMatchObject({ phase: 'repetition', fits: false });
    expect((await plans.plan(owner, at(9))).learned).toBe(5);
  });
  it('keeps the history when the plan or the topics change', async () => {
    const history = () =>
      Promise.all([
        db.answerAttempt.findMany({ where: { ownerId: owner }, orderBy: { id: 'asc' } }),
        db.questionReview.findMany({ where: { ownerId: owner }, orderBy: { questionId: 'asc' } }),
      ]);
    const before = await history();
    const later = input({ targetDate: '2027-02-10', minutesPerDay: 30 });
    await expect(plans.save(owner, later, at(9))).rejects.toThrow('another window');
    const { plan, learned } = await plans.plan(owner, at(9));
    const changed = await plans.save(owner, { ...later, version: plan?.version }, at(9));
    expect(changed).toMatchObject({
      learned,
      // The period still starts on 1 January: 32 of its 40 days are for new questions.
      plan: { version: 2, schedule: { phase: 'new', lastNewDay: '2027-02-01' } },
    });
    const choice = await studies.choice(owner);
    await studies.saveChoice(owner, {
      ...choice,
      topics: choice.topics.filter((topic) => topic.technologyId !== git),
    });
    expect((await plans.plan(owner, at(9))).learned).toBe(learned - 1);
    await studies.saveChoice(owner, { ...choice, version: choice.version + 1 });
    expect((await plans.plan(owner, at(9))).learned).toBe(learned);
    expect(await history()).toEqual(before);
  });
  it('plans nothing while it is paused and starts a new period after the date', async () => {
    const { version } = await saved(at(10));
    await expect(plans.pause(stranger, { version, paused: true }, at(10))).rejects.toThrow(
      'another window',
    );
    const paused = await plans.pause(owner, { version, paused: true }, at(10));
    expect(paused.plan).toMatchObject({ status: 'paused', work: { reviews: 0, fresh: 0 } });
    expect(await plans.session(owner, at(10))).toEqual({ status: 'paused', next: null });
    await expect(plans.pause(owner, { version, paused: false }, at(10))).rejects.toThrow(
      'another window',
    );
    const running = await plans.pause(owner, { version: version + 1, paused: false }, at(12));
    expect(running.plan).toMatchObject({ status: 'active', targetDate: '2027-02-10' });
    expect(running.plan?.work.reviews).toBeGreaterThan(0);

    const over = await saved(at(40));
    expect(over).toMatchObject({ status: 'finished', schedule: null, work: { reviews: 0 } });
    expect(await plans.session(owner, at(40))).toEqual({ status: 'finished', next: null });
    const again = input({ version: over.version, targetDate: '2027-02-20' });
    expect((await plans.save(owner, again, at(40))).plan).toMatchObject({
      status: 'active',
      schedule: { daysLeft: 10, lastNewDay: '2027-02-17' },
    });
    // A pause ends together with its period.
    const { version: last } = await saved(at(40));
    await plans.pause(owner, { version: last, paused: true }, at(40));
    const next = input({ version: last + 1, targetDate: '2027-03-20' });
    expect((await plans.save(owner, next, at(60))).plan).toMatchObject({ status: 'active' });
  });
});
it('counts what the saved vacancies ask for and what the profile already names', async () => {
  expect(await studies.demand(owner)).toEqual({ vacancies: 0, topics: [] });
  const add = (title: string, description: string) =>
    addApplication(db, owner, { company: `Demand ${title}`, title, description });
  await add('Senior Frontend Engineer', 'React and Git. React again.');
  await add('Senior Engineer', 'React.js');
  await add('Developer', 'Nothing known.');
  const fact = (title: string, approved: boolean) => ({
    id: randomUUID(),
    kind: 'skill',
    title,
    context: '',
    text: title,
    approved,
  });
  await db.candidateProfile.create({
    data: {
      ownerId: owner,
      content: {
        format: 2,
        name: 'Synthetic Owner',
        headline: '',
        email: '',
        phone: '',
        location: '',
        website: '',
        facts: [fact('React', true), fact('Git', false)],
      },
    },
  });
  expect(await studies.demand(owner)).toEqual({
    vacancies: 3,
    topics: [
      { technologyId: react, level: 'senior', count: 2, known: true },
      { technologyId: git, level: 'senior', count: 1, known: false },
    ],
  });
  expect((await studies.demand(stranger)).topics).toEqual([]);
  await db.candidateProfile.deleteMany({ where: { ownerId: owner } });
});
it('suggests topics from a saved vacancy of the owner', async () => {
  const { vacancy } = await addApplication(db, owner, {
    company: 'Synthetic company',
    title: 'Senior Frontend Engineer',
    description: 'React, Vue and Git.',
  });
  const { technologies, directions } = await catalogs.catalog(owner);
  const vue = technologies.find((item) => item.key === 'vue');
  if (!vue) throw new Error('No Vue');
  await catalogs.changeTechnology(owner, vue.id, { version: vue.version, hidden: true });
  expect(await studies.vacancyTopics(owner, vacancy.id)).toEqual([
    { technologyId: react, level: 'senior' },
    { technologyId: git, level: 'senior' },
  ]);
  const frontend = directions.find((item) => item.key === 'frontend');
  if (!frontend) throw new Error('No Frontend');
  await catalogs.changeDirection(owner, frontend.id, { version: frontend.version, hidden: true });
  expect(await studies.vacancyTopics(owner, vacancy.id)).toEqual([
    { technologyId: git, level: 'senior' },
  ]);
  await expect(studies.vacancyTopics(stranger, vacancy.id)).rejects.toThrow('Vacancy not found');
});
