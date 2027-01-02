import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AiService } from '../apps/api/src/ai/ai.service';
import { fixtures } from '../apps/api/src/ai/fixtures';
import { workerAi } from '../apps/api/src/ai/providers';
import { interviewDebrief } from '../apps/api/src/ai/tasks/interview-debrief';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import type { Prisma } from '../apps/api/src/generated/prisma/client';
import { BriefService } from '../apps/api/src/interview-help/brief.service';
import { CompanyMessageService } from '../apps/api/src/interview-help/company-message.service';
import { DebriefService } from '../apps/api/src/interview-help/debrief.service';
import { OperationsService } from '../apps/api/src/operations.service';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { QuestionsService } from '../apps/api/src/preparation/questions.service';
import { StudyService } from '../apps/api/src/preparation/study.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';
import { deleteApplication } from '../apps/api/src/record-changes';
import { addApplication } from './synthetic';

const db = new Database();
const crm = new CrmService(db);
const resumes = new ResumeService(db, crm);
const operations = new OperationsService(db, resumes);
const settings = new SettingsService(db);
const briefs = new BriefService(db, new StudyService(db));
const ai = new AiService(operations, settings);
const debriefs = new DebriefService(db, ai);
const messages = new CompanyMessageService(db, ai);
const questions = new QuestionsService(db);
const catalogs = new CatalogService(db);
const owner = `help-test-${randomUUID()}`;
const stranger = `help-test-${randomUUID()}`;
const workerId = randomUUID();
const factId = randomUUID();
let id = '';
let react = '';

beforeAll(async () => {
  await db.$connect();
  await catalogs.fill(owner);
  const { technologies } = await catalogs.catalog(owner);
  react = technologies.find((item) => item.key === 'react')!.id;
  const application = await addApplication(db, owner, {
    company: 'Synthetic Help Company',
    title: 'Senior React Engineer',
    description: 'Requirements:\n- React\n- Queues',
  });
  id = application.id;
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
        facts: [
          {
            id: factId,
            kind: 'project',
            title: 'Shop',
            context: '',
            text: 'React shop',
            approved: true,
          },
        ],
      },
    },
  });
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
  const where = { ownerId: owner };
  await db.workerHeartbeat.delete({ where: { id: workerId } });
  await db.operationRun.deleteMany({ where });
  await db.question.deleteMany({ where });
  await db.application.deleteMany({ where });
  await db.vacancy.deleteMany({ where });
  await db.company.deleteMany({ where });
  await db.candidateProfile.deleteMany({ where });
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.setting.deleteMany({ where });
  await db.$disconnect();
});
const saveQuestion = (wordings: string[], state = 'approved') =>
  questions.create(owner, {
    technologyId: react,
    level: 'senior',
    language: 'en',
    state,
    wordings,
    keyPoints: ['A point'],
  });

describe('before an interview', () => {
  it('starts from saved data, keeps edits and refuses an older window', async () => {
    const weak = await saveQuestion(['What is reconciliation?']);
    await db.questionReview.create({
      data: {
        questionId: weak.id,
        ownerId: owner,
        introducedOn: new Date('2026-06-01'),
        lastOn: new Date('2026-06-01'),
        dueOn: new Date('2026-06-02'),
        stability: 1,
        difficulty: 5,
        repetitions: 1,
        lastGrade: 'forgot',
        lastWording: 'What is reconciliation?',
        lastMissed: [],
      },
    });
    const brief = await briefs.get(owner, id);
    expect(brief).toMatchObject({
      version: 0,
      requirements: ['React', 'Queues'],
      exampleIds: [factId],
      questions: null,
    });
    expect(brief.topics.find((topic) => topic.technologyId === react)).toMatchObject({
      questions: 1,
      learned: 1,
      weak: [{ questionId: weak.id, text: 'What is reconciliation?' }],
    });
    const edited = {
      version: 0,
      link: 'https://example.test/call',
      requirements: ['React 19'],
      exampleIds: [factId, randomUUID()],
      questions: [],
      notes: 'Bring water',
    };
    await expect(briefs.save(stranger, id, edited)).rejects.toThrow('Application not found.');
    expect(await briefs.save(owner, id, edited)).toMatchObject({
      version: 1,
      requirements: ['React 19'],
      // An unknown example is never shown.
      exampleIds: [factId],
      questions: [],
    });
    await expect(briefs.save(owner, id, edited)).rejects.toThrow('changed in another window');
    await expect(
      briefs.save(owner, id, { ...edited, version: 1, link: 'javascript:alert(1)' }),
    ).rejects.toThrow();
  });
});
describe('after an interview', () => {
  it('keeps the order, reviews with AI and drops a review of changed words', async () => {
    await debriefs.add(owner, id, {
      items: [
        { question: 'How does React batch updates?', answer: 'In one render' },
        { question: 'Explain reconciliation' },
      ],
    });
    const { items } = await debriefs.add(owner, id, { items: [{ question: 'Any questions?' }] });
    expect(items.map((item) => item.question)).toEqual([
      'How does React batch updates?',
      'Explain reconciliation',
      'Any questions?',
    ]);
    const run = await debriefs.review(owner, id, { explainIn: 'ru' });
    const { input: raw } = await db.operationRun.findUniqueOrThrow({ where: { id: run.id } });
    const input = interviewDebrief.input.parse(raw);
    const { data } = interviewDebrief.prompt(input, (text) => text);
    const output = interviewDebrief.check!(
      interviewDebrief.output.parse(fixtures['interview.debrief'](data as Record<string, unknown>)),
      input,
    );
    await db.operationRun.update({ where: { id: run.id }, data: { status: 'succeeded', output } });
    const reviewed = await debriefs.list(owner, id);
    expect(reviewed.level).toBe('senior');
    expect(reviewed.items[0].review).toMatchObject({ topic: 'React', grade: 'hard' });
    expect(reviewed.items[1].review).toMatchObject({ grade: null, comment: null });
    const changed = await debriefs.update(owner, id, items[2].id, { question: 'Any doubts?' });
    expect(changed.items[2]).toMatchObject({ question: 'Any doubts?', review: null });
    expect(changed.items[0].review).not.toBeNull();
    await expect(debriefs.list(stranger, id)).rejects.toThrow('Application not found.');
    await expect(debriefs.remove(stranger, id, items[0].id)).rejects.toThrow('Question not found.');
  });
  it('adds a new question as a draft and a known one as another wording', async () => {
    const { items } = await debriefs.list(owner, id);
    const [batching, reconciliation] = items;
    const draft = {
      as: 'question',
      technologyId: react,
      level: 'senior',
      language: 'en',
      keyPoints: ['One render'],
    };
    const added = await debriefs.toBank(owner, id, batching.id, draft);
    const saved = await db.question.findUniqueOrThrow({
      where: { id: added.items[0].questionId! },
    });
    expect(saved).toMatchObject({ state: 'draft', applicationId: id, keyPoints: ['One render'] });
    await expect(debriefs.toBank(owner, id, batching.id, draft)).rejects.toThrow('already');

    const { known } = reconciliation;
    expect(known).toMatchObject({ same: false, room: true });
    await expect(debriefs.toBank(owner, id, reconciliation.id, draft)).rejects.toThrow(
      'A similar question is already in the bank.',
    );
    await expect(
      debriefs.toBank(owner, id, reconciliation.id, { as: 'wording', questionId: saved.id }),
    ).rejects.toThrow('another window');
    await debriefs.toBank(owner, id, reconciliation.id, {
      as: 'wording',
      questionId: known!.questionId,
    });
    expect((await questions.question(owner, known!.questionId)).wordings).toEqual([
      'What is reconciliation?',
      'Explain reconciliation',
    ]);
    // A question that was deleted from the bank can be added again.
    await questions.remove(owner, saved.id);
    expect((await debriefs.list(owner, id)).items[0].questionId).toBeNull();
  });
  it('offers no room when a question has three wordings', async () => {
    await saveQuestion(['What is hydration?', 'Describe hydration', 'Hydration: what is it?']);
    const { items } = await debriefs.add(owner, id, { items: [{ question: 'Explain hydration' }] });
    const asked = items.at(-1)!;
    expect(asked.known).toMatchObject({ same: false, room: false });
    await expect(
      debriefs.toBank(owner, id, asked.id, { as: 'wording', questionId: asked.known!.questionId }),
    ).rejects.toThrow('three wordings');
  });
});

describe('letters of a company', () => {
  const letter = { text: 'Status: Rejected', today: '2027-01-02', language: 'ru', consent: true };
  it('reads a letter only of an own application and after a consent', async () => {
    await expect(messages.read(stranger, id, letter)).rejects.toThrow('Application not found.');
    await expect(messages.read(owner, id, { ...letter, consent: false })).rejects.toThrow();
    const run = await messages.read(owner, id, letter);
    expect(run).toMatchObject({ task: 'message.read', targetId: id, status: 'queued' });
    expect((await operations.get(owner, run.id)).input).toEqual({
      text: letter.text,
      today: letter.today,
      language: letter.language,
    });
  });
  it('gives the file of an own interview and forgets the letters with the application', async () => {
    const other = await addApplication(db, owner, { company: 'Calendar Company', title: 'QA' });
    const interview = await db.interview.create({
      data: {
        applicationId: other.id,
        type: 'technical',
        scheduledAt: new Date('2027-01-07T13:30:00Z'),
        timezone: 'Europe/Kyiv',
      },
    });
    expect(await messages.calendar(owner, other.id, interview.id)).toContain(
      'SUMMARY:QA · Calendar Company',
    );
    for (const [person, application] of [
      [stranger, other.id],
      [owner, id],
    ])
      await expect(messages.calendar(person, application, interview.id)).rejects.toThrow(
        'Interview not found.',
      );
    const run = await messages.read(owner, other.id, letter);
    await deleteApplication(db, owner, other.id, 0);
    await expect(operations.get(owner, run.id)).rejects.toThrow('Operation not found.');
  });
});
