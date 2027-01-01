import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import core from '../apps/api/questions/core.json';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import { isClosedInDemo } from '../apps/api/src/demo/demo.controller';
import { DemoService } from '../apps/api/src/demo/demo.service';
import { demoOwner } from '../apps/api/src/owner';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { QuestionsService } from '../apps/api/src/preparation/questions.service';
import { StarterService } from '../apps/api/src/preparation/starter.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';

const db = new Database();
const catalogs = new CatalogService(db);
const starter = new StarterService(db);
const questions = new QuestionsService(db);
const crm = new CrmService(db);
const demo = new DemoService(db, crm, new ResumeService(db), catalogs, starter);
const owner = `integration-${randomUUID()}`;
const where = { ownerId: owner };
let folder: string;
const file = (records: object[]) =>
  writeFile(
    join(folder, 'mine.json'),
    JSON.stringify({ format: 'jobhunt-questions', version: 1, questions: records }),
  );
const record = (wording: string, keyPoints = ['The idea']) => ({
  technology: 'git',
  level: 'senior',
  language: 'en',
  state: 'approved',
  wordings: [wording],
  keyPoints,
});
const list = async () => (await questions.list(owner, { page: '1' })).items;

beforeAll(async () => {
  await db.$connect();
  await catalogs.fill(owner);
  folder = await mkdtemp(join(tmpdir(), 'questions-'));
});
afterAll(async () => {
  await demo.erase();
  await db.question.deleteMany({ where });
  await db.setting.deleteMany({ where });
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.$disconnect();
  await rm(folder, { recursive: true, force: true });
});
it('offers a question of a file once, also after it is changed or deleted', async () => {
  const missing = join(folder, 'missing');
  expect(await starter.fill(owner, [missing])).toEqual({ added: 0, unreadable: [] });
  await file([record('What is a blob?'), record('What is a tree?')]);
  await writeFile(join(folder, 'broken.json'), '{');
  expect(await starter.fill(owner, [folder])).toEqual({ added: 2, unreadable: ['broken.json'] });
  const [first] = (await list()).filter((item) => item.wordings[0] === 'What is a blob?');
  await questions.remove(owner, first.id);
  await file([
    record('What is a blob?', ['Corrected']),
    record('What is a tree?', ['Corrected']),
    record('What is a tag?'),
  ]);
  expect((await starter.fill(owner, [folder])).added).toBe(1);
  expect((await starter.fill(owner, [folder])).added).toBe(0);
  const saved = await list();
  expect(saved.map((item) => item.wordings[0]).sort()).toEqual([
    'What is a tag?',
    'What is a tree?',
  ]);
  expect(saved.every((item) => item.keyPoints[0] === 'The idea')).toBe(true);
});
it('fills and erases the demo without touching other data', async () => {
  const before = await db.question.count({ where });
  await demo.prepare();
  const of = { ownerId: demoOwner };
  expect(await db.application.count({ where: of })).toBe(5);
  expect(await db.question.count({ where: of })).toBe(core.questions.length);
  expect(await db.candidateProfile.count({ where: of })).toBe(1);
  const artifact = await db.resumeArtifact.create({
    data: { ...of, name: 'Demo', storageKey: `${randomUUID()}.pdf`, checksum: 'x', size: 1 },
  });
  // A second start begins again.
  await demo.prepare();
  expect(await db.application.count({ where: of })).toBe(5);
  await demo.erase();
  for (const count of [
    db.application.count({ where: of }),
    db.question.count({ where: of }),
    db.setting.count({ where: of }),
    db.candidateProfile.count({ where: of }),
    db.resumeArtifact.count({ where: { id: artifact.id } }),
  ])
    expect(await count).toBe(0);
  expect(await db.question.count({ where })).toBe(before);
});
it('keeps prepared answers inside the demo and the computer outside of it', async () => {
  const value = { all: { provider: 'demo', model: '', fallback: null } };
  await expect(
    new SettingsService(db).update(owner, 'ai.routing', { version: 0, value }),
  ).rejects.toThrow('Check the highlighted fields.');
  for (const path of ['settings/ai.routing', 'ai/check', 'notifications/test', 'speech/models/x'])
    expect(isClosedInDemo('POST', `/api/v1/${path}`), path).toBe(true);
  expect(isClosedInDemo('GET', '/api/v1/settings/ai.routing')).toBe(false);
  expect(isClosedInDemo('POST', '/api/v1/quick-entry')).toBe(false);
});
