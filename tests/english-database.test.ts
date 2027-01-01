import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AiService } from '../apps/api/src/ai/ai.service';
import { workerAi } from '../apps/api/src/ai/providers';
import { fixtures } from '../apps/api/src/ai/fixtures';
import { englishReview } from '../apps/api/src/ai/tasks/english-review';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import type { Prisma } from '../apps/api/src/generated/prisma/client';
import { EnglishService } from '../apps/api/src/english/english.service';
import { OperationsService } from '../apps/api/src/operations.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';

const db = new Database();
const operations = new OperationsService(db, new ResumeService(db, new CrmService(db)));
const settings = new SettingsService(db);
const english = new EnglishService(db, new AiService(operations, settings), settings);
const owner = `english-test-${randomUUID()}`;
const stranger = `english-test-${randomUUID()}`;
const workerId = randomUUID();
const timezone = 'Europe/Kyiv';
const day = (number: number) => new Date(Date.UTC(2026, 5, number, 9));
const card = async (key: string, now = day(1)) =>
  (await english.list(owner, { timezone }, now)).cards.find((item) => item.key === key);
const key = 'recruiter.salary';

beforeAll(async () => {
  await db.$connect();
  await db.workerHeartbeat.create({
    data: {
      id: workerId,
      aiStatus: 'configured',
      ai: workerAi() as unknown as Prisma.InputJsonValue,
    },
  });
  await settings.update(owner, 'ai.routing', { version: 0, value: { all: { provider: 'fake' } } });
});
afterAll(async () => {
  await db.englishCard.deleteMany({ where: { ownerId: { in: [owner, stranger] } } });
  await db.operationRun.deleteMany({ where: { ownerId: owner } });
  await db.studySelection.deleteMany({ where: { ownerId: owner } });
  await db.technology.deleteMany({ where: { ownerId: owner } });
  await db.direction.deleteMany({ where: { ownerId: owner } });
  await db.setting.deleteMany({ where: { ownerId: owner } });
  await db.workerHeartbeat.deleteMany({ where: { id: workerId } });
  await db.$disconnect();
});
/** Finishes a check the way the worker does. */
async function finish(id: string) {
  const run = await db.operationRun.findUniqueOrThrow({ where: { id } });
  const input = englishReview.input.parse(run.input);
  const { data } = englishReview.prompt(input, (text) => text);
  const output = englishReview.check!(
    englishReview.output.parse(fixtures['english.review'](data as Record<string, unknown>)),
    input,
  );
  await db.operationRun.update({ where: { id }, data: { status: 'succeeded', output } });
  return output;
}

describe('English practice', () => {
  it('repeats a card at growing intervals and records each repetition once', async () => {
    expect(await card(key)).toMatchObject({ state: 'new', repetition: 0, dueOn: null });
    const grade = { key, repetition: 0, grade: 'good', timezone };
    const [first, second] = await Promise.allSettled([
      english.grade(owner, grade, day(1)),
      english.grade(owner, grade, day(1)),
    ]);
    expect([first.status, second.status].sort()).toEqual(['fulfilled', 'rejected']);
    const saved = (await card(key))!;
    expect(saved).toMatchObject({ state: 'later', repetition: 1, lastGrade: 'good' });
    const due = new Date(`${saved.dueOn}T09:00:00Z`);
    expect(await card(key, due)).toMatchObject({ state: 'due' });
    const { dueOn } = await english.grade(owner, { ...grade, repetition: 1 }, due);
    expect(Date.parse(dueOn) - due.getTime()).toBeGreaterThan(due.getTime() - day(1).getTime());
    expect((await english.list(owner, { timezone }, due)).answeredToday).toBe(1);
    expect((await english.list(stranger, { timezone }, due)).answeredToday).toBe(0);
  });
  it('shows cards of the chosen level and keeps the ones already practised', async () => {
    const keys = async () =>
      (await english.list(owner, { timezone })).cards.map((item) => item.key);
    expect(await keys()).toContain('recruiter.company');
    expect(await keys()).not.toContain('recruiter.counter-offer');
    await english.grade(owner, {
      key: 'recruiter.company',
      repetition: 0,
      grade: 'hard',
      timezone,
    });
    await settings.update(owner, 'application.english', { version: 0, value: { level: 'B1' } });
    expect(await keys()).toContain('recruiter.company');
    expect(await keys()).not.toContain('recruiter.questions');
    await settings.update(owner, 'application.english', { version: 1, value: { level: 'C1' } });
    expect(await keys()).toContain('recruiter.counter-offer');
  });
  it('adds the words of a direction that the owner studies', async () => {
    const word = 'vocabulary.devops-blast-radius';
    expect(await card('vocabulary.bottleneck')).toMatchObject({ translation: 'узкое место' });
    expect(await card(word)).toBeUndefined();
    const ownerId = owner;
    const names = { nameEn: 'X', nameRu: 'X', position: 1 };
    const { id: directionId } = await db.direction.create({
      data: { ownerId, key: 'devops', ...names },
    });
    const { id: technologyId } = await db.technology.create({
      data: { ownerId, key: 'docker', ...names, directions: { create: { directionId } } },
    });
    await db.studySelection.create({
      data: { ownerId, language: 'ru', topics: { create: { technologyId, level: 'senior' } } },
    });
    expect(await card(word)).toMatchObject({ topic: 'devops', kind: 'vocabulary' });
    await db.studySelection.delete({ where: { ownerId } });
    expect(await card(word)).toBeUndefined();
  });
  it('makes, practises and deletes own cards of one owner only', async () => {
    await english.add(owner, { prompt: 'Describe your last release.', points: ['Date', 'Risk'] });
    const own = (await english.list(owner, { timezone })).cards.find(
      (item) => item.kind === 'own',
    )!;
    expect(own).toMatchObject({ prompt: 'Describe your last release.', points: ['Date', 'Risk'] });
    await expect(english.remove(stranger, own.key)).rejects.toThrow('Card not found.');
    await expect(
      english.grade(stranger, { key: own.key, repetition: 0, grade: 'good', timezone }),
    ).rejects.toThrow('Card not found.');
    await expect(english.remove(owner, key)).rejects.toThrow('Only your own cards can be deleted.');
    await english.remove(owner, own.key);
    expect(await card(own.key)).toBeUndefined();
    await expect(english.add(owner, { prompt: ' ' })).rejects.toThrow();
  });
  it('checks a saved answer and makes cards only of chosen mistakes', async () => {
    const answer = 'I has many tasks and I am ready.';
    const shown = { key: 'behavioural.conflict', repetition: 0, answer, explainIn: 'ru' };
    const run = await english.check(owner, shown);
    expect((await english.check(owner, shown)).id).toBe(run.id);
    expect(await card(shown.key)).toMatchObject({ answer, repetition: 0, state: 'new' });
    const { answers, mistakes } = await finish(run.id);
    expect(answers[0].corrected).toBe('I have many tasks and I am ready.');
    expect(mistakes.map(({ quote }) => quote)).toEqual(['I has']);
    expect(await english.mistakeKinds(owner)).toEqual({ agreement: 1 });
    expect((await english.list(owner, { timezone })).cards.some((c) => c.kind === 'mistake')).toBe(
      false,
    );
    const choice = { runId: run.id, chosen: [1, 5] };
    await expect(english.addMistakes(stranger, choice)).rejects.toThrow('Card not found.');
    expect(await english.addMistakes(owner, choice)).toEqual({ added: 1, known: 0 });
    expect(await english.addMistakes(owner, choice)).toEqual({ added: 0, known: 1 });
    const made = (await english.list(owner, { timezone })).cards.filter(
      (c) => c.kind === 'mistake',
    );
    expect(made).toHaveLength(1);
    expect(made[0].points[0]).toBe('I have');

    const again = await english.check(owner, { ...shown, answer: 'He say I has time.' });
    await finish(again.id);
    expect(await english.mistakeKinds(owner)).toEqual({ agreement: 2 });
    await english.grade(owner, { key: shown.key, repetition: 0, grade: 'good', timezone });
    expect(await card(shown.key)).toMatchObject({ answer: '', repetition: 1 });
    await expect(english.check(owner, shown)).rejects.toThrow('changed in another window');
  });
});
