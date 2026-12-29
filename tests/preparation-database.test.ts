import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import { systemDirections, systemSharedTopics } from '../apps/api/src/preparation/catalog.data';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { templateFile } from '../apps/api/src/preparation/question-file';
import { QuestionsService } from '../apps/api/src/preparation/questions.service';
import { planQuestions, StudyService } from '../apps/api/src/preparation/study.service';

const db = new Database();
const catalogs = new CatalogService(db);
const studies = new StudyService(db);
const questions = new QuestionsService(db);
const owner = `integration-${randomUUID()}`;
const stranger = `integration-${randomUUID()}`;
const system = [
  ...systemDirections.flatMap((direction) => direction.technologies),
  ...systemSharedTopics,
];
const names = (en: string) => ({ en, ru: '', uk: '' });
const technology = async (key: string, of = owner) => {
  const row = (await catalogs.catalog(of)).technologies.find((item) => item.key === key);
  if (!row) throw new Error(`No technology ${key}`);
  return row;
};
const direction = async (key: string) => {
  const row = (await catalogs.catalog(owner)).directions.find((item) => item.key === key);
  if (!row) throw new Error(`No direction ${key}`);
  return row;
};
const question = async (wording: string, change: object = {}) => ({
  technologyId: (await technology('react')).id,
  level: 'middle',
  language: 'en',
  wordings: [wording],
  keyPoints: ['The idea'],
  ...change,
});
const jsonFile = (content: unknown) =>
  ({ buffer: Buffer.from(JSON.stringify(content)) }) as Express.Multer.File;
const questionFile = (records: unknown[]) =>
  jsonFile({ format: 'jobhunt-questions', version: 1, questions: records });
const record = (wording: string, change: object = {}) => ({
  technology: 'git',
  level: 'junior',
  language: 'en',
  wordings: [wording],
  keyPoints: ['The idea'],
  ...change,
});

beforeAll(async () => {
  await db.$connect();
  await catalogs.fill(owner);
  await catalogs.fill(stranger);
});
afterAll(async () => {
  const where = { ownerId: { in: [owner, stranger] } };
  await db.question.deleteMany({ where });
  await db.studySelection.deleteMany({ where });
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.$disconnect();
});
describe('study catalog', () => {
  it('starts with every built-in direction, technology and shared topic', async () => {
    const { directions, technologies } = await catalogs.catalog(owner);
    expect(directions.map((item) => item.key)).toEqual(systemDirections.map((item) => item.key));
    expect(technologies.map((item) => item.key)).toEqual(system.map((item) => item.key));
    for (const { key, technologies: own } of systemDirections) {
      const { id } = await direction(key);
      expect(
        technologies.filter((item) => item.directionIds.includes(id)).map((item) => item.key),
      ).toEqual(own.map((item) => item.key));
    }
    expect(technologies.filter((item) => item.shared).map((item) => item.key)).toEqual(
      systemSharedTopics.map((item) => item.key),
    );
  });
  it('repeats the fill without duplicates and keeps every change of the owner', async () => {
    const vue = await technology('vue');
    const mobile = await direction('mobile');
    const php = await technology('php');
    await catalogs.changeTechnology(owner, vue.id, {
      version: vue.version,
      names: { en: 'Vue 3', ru: 'Vue 3', uk: 'Vue 3' },
      placement: { shared: false, directionIds: [mobile.id] },
    });
    await catalogs.changeTechnology(owner, php.id, { version: php.version, hidden: true });
    await catalogs.changeDirection(owner, mobile.id, { version: mobile.version, hidden: true });
    const { directions } = await catalogs.catalog(owner);
    await catalogs.orderDirections(owner, { ids: directions.map((item) => item.id).reverse() });
    const changed = await catalogs.catalog(owner);
    expect(changed.directions[0].key).toBe('security');

    await Promise.all([catalogs.fill(owner), catalogs.fill(owner)]);
    expect(await catalogs.catalog(owner)).toEqual(changed);
  });
  it('adds only the missing built-in entries to an older workspace', async () => {
    const before = await catalogs.catalog(owner);
    const flutter = await technology('flutter');
    await db.technology.delete({ where: { id: flutter.id } });
    await catalogs.fill(owner);
    const after = await catalogs.catalog(owner);
    expect(after.technologies).toHaveLength(before.technologies.length);
    expect((await technology('flutter')).directionIds).toEqual(flutter.directionIds);
    expect((await technology('vue')).names.en).toBe('Vue 3');
  });
  it('offers an added technology of two directions without a code change', async () => {
    const backend = await direction('backend');
    const devops = await direction('devops');
    const rust = await catalogs.addTechnology(owner, {
      names: names('Rust'),
      shared: false,
      directionIds: [backend.id, devops.id],
    });
    expect(rust).toMatchObject({
      key: 'rust',
      system: false,
      names: { en: 'Rust', ru: 'Rust', uk: 'Rust' },
    });
    expect((await technology('rust')).directionIds.sort()).toEqual([backend.id, devops.id].sort());
    await expect(
      catalogs.addTechnology(owner, { names: names(' rust '), shared: true, directionIds: [] }),
    ).rejects.toThrow('already in the catalog');
    for (const invalid of [
      { names: names('No place'), shared: false, directionIds: [] },
      { names: names('Two places'), shared: true, directionIds: [backend.id] },
      { names: names(' '), shared: true, directionIds: [] },
    ])
      await expect(catalogs.addTechnology(owner, invalid)).rejects.toThrow('highlighted');
  });
  it('orders one group and leaves the others in place', async () => {
    const all = (await catalogs.catalog(owner)).technologies;
    const backend = await direction('backend');
    const group = all.filter((item) => item.directionIds.includes(backend.id));
    const ids = group.map((item) => item.id).reverse();
    await catalogs.orderTechnologies(owner, { ids });
    const after = (await catalogs.catalog(owner)).technologies;
    expect(
      after.filter((item) => item.directionIds.includes(backend.id)).map((item) => item.id),
    ).toEqual(ids);
    const others = (rows: typeof all) =>
      rows.filter((item) => !ids.includes(item.id)).map((item) => item.id);
    expect(others(after)).toEqual(others(all));
    await expect(
      catalogs.orderTechnologies(owner, { ids: [...ids, randomUUID()] }),
    ).rejects.toThrow('catalog changed');
  });
  it('refuses stale changes and entries of another owner', async () => {
    const go = await technology('go');
    await catalogs.changeTechnology(owner, go.id, { version: go.version, names: names('Golang') });
    await expect(
      catalogs.changeTechnology(owner, go.id, { version: go.version, hidden: true }),
    ).rejects.toThrow('catalog changed');
    const qa = await direction('qa');
    await expect(
      catalogs.changeDirection(owner, qa.id, { version: qa.version + 1, hidden: true }),
    ).rejects.toThrow('catalog changed');
    await expect(
      catalogs.changeDirection(stranger, qa.id, { version: 1, hidden: true }),
    ).rejects.toThrow('Direction not found');
    await expect(
      catalogs.changeTechnology(stranger, go.id, { version: 2, hidden: true }),
    ).rejects.toThrow('Technology not found');
    await expect(
      catalogs.addTechnology(stranger, {
        names: names('Zig'),
        shared: false,
        directionIds: [qa.id],
      }),
    ).rejects.toThrow('Direction not found');
    await expect(catalogs.removeDirection(stranger, qa.id)).rejects.toThrow('not found');
    await expect(catalogs.removeTechnology(stranger, go.id)).rejects.toThrow('not found');
  });
  it('deletes only own entries that nothing depends on', async () => {
    await expect(catalogs.removeDirection(owner, (await direction('qa')).id)).rejects.toThrow(
      'Built-in',
    );
    await expect(catalogs.removeTechnology(owner, (await technology('git')).id)).rejects.toThrow(
      'Built-in',
    );
    const games = await catalogs.addDirection(owner, { names: names('Games') });
    const unity = await catalogs.addTechnology(owner, {
      names: names('Unity'),
      shared: false,
      directionIds: [games.id],
    });
    await expect(catalogs.removeDirection(owner, games.id)).rejects.toThrow('Move or delete');
    const saved = await questions.create(
      owner,
      await question('What is a prefab?', { technologyId: unity.id }),
    );
    await expect(catalogs.removeTechnology(owner, unity.id)).rejects.toThrow('questions first');
    await questions.remove(owner, saved.id);
    await catalogs.removeTechnology(owner, unity.id);
    await catalogs.removeDirection(owner, games.id);
    expect((await catalogs.catalog(owner)).directions.map((item) => item.key)).not.toContain(
      'games',
    );
  });
});
describe('chosen topics', () => {
  it('combines technologies of two directions and shared topics, each with its own level', async () => {
    expect(await studies.choice(owner)).toEqual({ version: 0, language: null, topics: [] });
    const topics = [
      { technologyId: (await technology('nodejs')).id, level: 'senior' },
      { technologyId: (await technology('react')).id, level: 'middle' },
      { technologyId: (await technology('git')).id, level: 'junior' },
    ];
    const saved = await studies.saveChoice(owner, { version: 0, language: 'en', topics });
    expect(saved).toMatchObject({ version: 1, language: 'en' });
    expect(new Set(saved.topics)).toEqual(new Set(topics));
    await expect(
      studies.saveChoice(owner, { version: 0, language: 'en', topics: [] }),
    ).rejects.toThrow('another window');
    expect((await studies.choice(owner)).topics).toHaveLength(3);
  });
  it('refuses hidden and foreign technologies but keeps a chosen one that was hidden later', async () => {
    const { version, topics } = await studies.choice(owner);
    const save = (added: { technologyId: string; level: string }[]) =>
      studies.saveChoice(owner, { version, language: 'en', topics: [...topics, ...added] });
    for (const technologyId of [
      (await technology('php')).id, // hidden itself
      (await technology('flutter')).id, // its only direction is hidden
      (await technology('git', stranger)).id,
    ])
      await expect(save([{ technologyId, level: 'middle' }])).rejects.toThrow('no longer');
    await expect(save([topics[0]])).rejects.toThrow('highlighted');
    const git = await technology('git');
    await catalogs.changeTechnology(owner, git.id, { version: git.version, hidden: true });
    expect((await save([])).topics).toHaveLength(3);
    await catalogs.changeTechnology(owner, git.id, { version: git.version + 1, hidden: false });
  });
  it('lets only approved questions of the chosen topic, level and language into a plan', async () => {
    const approved = await questions.create(
      owner,
      await question('What is JSX?', { state: 'approved' }),
    );
    await questions.create(owner, await question('What are hooks?'));
    await questions.create(
      owner,
      await question('What is a fiber?', { state: 'approved', level: 'senior' }),
    );
    await questions.create(
      owner,
      await question('Что такое JSX?', { state: 'approved', language: 'ru' }),
    );
    await questions.create(
      owner,
      await question('What is Vue?', {
        state: 'approved',
        technologyId: (await technology('vue')).id,
      }),
    );
    const choice = await studies.choice(owner);
    const planned = await db.question.findMany({ where: planQuestions(owner, choice) });
    expect(planned.map((row) => row.id)).toEqual([approved.id]);
    const overview = await studies.overview(owner);
    expect(overview.questions).toBe(5);
    const react = (await technology('react')).id;
    expect(overview.topics.find((topic) => topic.technologyId === react)).toMatchObject({
      ready: 1,
      drafts: 1,
      others: 2, // a senior and a Russian question
    });
    const nothing = planQuestions(owner, { version: 0, language: null, topics: [] });
    expect(await db.question.count({ where: nothing })).toBe(0);
  });
});
describe('questions', () => {
  it('accepts one to three different wordings', async () => {
    const wordings = ['Why use keys?', 'What are keys for?', 'What breaks without keys?'];
    const saved = await questions.create(owner, await question('', { wordings }));
    expect(saved).toMatchObject({ wordings, state: 'draft', origin: 'manual', version: 1 });
    for (const invalid of [
      [...wordings, 'A fourth wording'],
      [],
      [' '],
      ['Same wording', ' same  WORDING '],
    ])
      await expect(
        questions.create(owner, await question('', { wordings: invalid })),
      ).rejects.toThrow('highlighted');
    await expect(
      db.questionVariant.create({ data: { questionId: saved.id, position: 4, text: 'Fourth' } }),
    ).rejects.toThrow();
  });
  it('validates fields and requires a technology of the owner', async () => {
    for (const change of [
      { level: 'expert' },
      { language: 'de' },
      { state: 'ready' },
      { keyPoints: [] },
      { keyPoints: ['zero \0 character'] },
      { sourceUrl: 'javascript:alert(1)' },
      { sourceUrl: 'https://example.com/\0' },
      { extra: true },
    ])
      await expect(questions.create(owner, await question('Invalid?', change))).rejects.toThrow(
        'highlighted',
      );
    await expect(
      questions.create(
        owner,
        await question('Foreign?', { technologyId: (await technology('git', stranger)).id }),
      ),
    ).rejects.toThrow('Technology not found');
  });
  it('edits a question once per version and keeps the records of its wordings', async () => {
    const input = await question('What is state?', {
      wordings: ['What is state?', 'Describe state'],
    });
    const saved = await questions.create(owner, input);
    const stored = () =>
      db.questionVariant.findMany({
        where: { questionId: saved.id },
        orderBy: { position: 'asc' },
      });
    const [first] = await stored();
    const change = {
      ...input,
      version: 1,
      wordings: ['What is component state?'],
      sourceUrl: 'https://example.com/state',
      state: 'approved',
    };
    const updated = await questions.update(owner, saved.id, change);
    expect(updated).toMatchObject({
      version: 2,
      wordings: ['What is component state?'],
      sourceUrl: 'https://example.com/state',
      state: 'approved',
    });
    expect((await stored()).map((row) => row.id)).toEqual([first.id]);
    await expect(questions.update(owner, saved.id, change)).rejects.toThrow('another window');
    await expect(questions.update(stranger, saved.id, change)).rejects.toThrow('not found');
    await expect(questions.question(stranger, saved.id)).rejects.toThrow('not found');
    await expect(questions.remove(stranger, saved.id)).rejects.toThrow('not found');
  });
  it('refuses an exact duplicate, also when it is created twice at once', async () => {
    const input = await question('What is a portal?');
    const results = await Promise.allSettled([
      questions.create(owner, input),
      questions.create(owner, input),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(
      questions.create(owner, await question(' what IS  a portal? ', { level: 'senior' })),
    ).rejects.toThrow('already saved');
    const other = await questions.create(owner, await question('What is a ref?'));
    await expect(questions.update(owner, other.id, { ...input, version: 1 })).rejects.toThrow(
      'already saved',
    );
    await questions.create(
      owner,
      await question('What is a portal?', { technologyId: (await technology('vue')).id }),
    );
  });
  it('searches, filters and limits pages', async () => {
    const react = (await technology('react')).id;
    const search = await questions.list(owner, { q: 'PORTAL', technologyId: react });
    expect(search).toMatchObject({ total: 1, page: 1, pageSize: 50 });
    expect(search.items[0].wordings).toEqual(['What is a portal?']);
    expect((await questions.list(owner, { language: 'ru' })).total).toBe(1);
    const approved = await questions.list(owner, { state: 'approved', level: 'senior' });
    expect(approved.items.map((item) => item.wordings[0])).toEqual(['What is a fiber?']);
    expect((await questions.list(stranger, {})).total).toBe(0);
    for (const query of [
      { page: '0' },
      { level: 'expert' },
      { technologyId: 'x' },
      { other: '1' },
      { q: 'a\0b' },
    ])
      await expect(questions.list(owner, query)).rejects.toThrow('highlighted');
  });
  it('approves and deletes marked questions or everything that the owner saw', async () => {
    const technologyId = (await technology('angular')).id;
    const saved = [];
    for (const wording of ['One?', 'Two?', 'Three?'])
      saved.push(await questions.create(owner, await question(wording, { technologyId })));
    const ids = saved.map((item) => item.id);
    const filter = { technologyId };
    const bulk = (action: string, target: object, of = owner) =>
      questions.bulk(of, { action, target });
    expect(await bulk('approve', { ids }, stranger)).toEqual({ count: 0 });
    expect(await bulk('approve', { ids: [ids[0]] })).toEqual({ count: 1 });
    expect(await questions.question(owner, ids[0])).toMatchObject({
      state: 'approved',
      version: 2,
    });
    await expect(bulk('approve', { filter, total: 2 })).rejects.toThrow('list changed');
    expect(await bulk('approve', { filter, total: 3 })).toEqual({ count: 2 });
    await expect(bulk('delete', { filter, total: 9 })).rejects.toThrow('list changed');
    await expect(bulk('delete', {})).rejects.toThrow('highlighted');
    expect(await bulk('delete', { filter, total: 3 }, stranger).catch(() => 'refused')).toBe(
      'refused',
    );
    expect(await bulk('delete', { filter, total: 3 })).toEqual({ count: 3 });
    expect((await questions.list(owner, filter)).total).toBe(0);
  });
});
describe('question files', () => {
  const count = () => db.question.count({ where: { ownerId: owner } });
  it('reports every unusable record and saves nothing without consent', async () => {
    const before = await count();
    const file = questionFile([
      record('What is a commit?', { state: 'approved' }),
      record('What is a branch?', { level: 'expert', technology: 'cobol' }),
      'not a question',
      record('  WHAT is a   commit? '),
      record('What is JSX?', { technology: 'react' }),
      record('What is a tag?', { answer: 'A name' }),
    ]);
    const preview = await questions.preview(owner, file);
    expect(preview.map((item) => item.status)).toEqual([
      'new',
      'invalid',
      'invalid',
      'duplicate',
      'duplicate',
      'invalid',
    ]);
    expect(preview.map((item) => item.problems.map((problem) => problem.field))).toEqual([
      [],
      ['level', 'technology'],
      [''],
      ['wordings'],
      ['wordings'],
      ['answer'],
    ]);
    await expect(questions.importFile(owner, file, false)).rejects.toThrow('Confirm');
    expect(await count()).toBe(before);
    expect(await questions.importFile(owner, file, true)).toEqual({ created: 1, skipped: 5 });
    expect(await count()).toBe(before + 1);
    const { items } = await questions.list(owner, { q: 'commit' });
    expect(items[0]).toMatchObject({ origin: 'import', state: 'approved', level: 'junior' });
    await expect(questions.importFile(owner, file, true)).rejects.toThrow('no new questions');
  });
  it('imports an exported file into another workspace unchanged', async () => {
    const file = await questions.exportFile(owner, { language: 'en' });
    const known = new Set((await catalogs.catalog(stranger)).technologies.map((item) => item.key));
    expect(file.questions.every((item) => known.has(item.technology))).toBe(true);
    expect(await questions.importFile(stranger, jsonFile(file), false)).toEqual({
      created: file.questions.length,
      skipped: 0,
    });
    const copy = await questions.exportFile(stranger, {});
    const sorted = (items: typeof file.questions) =>
      items.toSorted((a, b) => a.wordings[0].localeCompare(b.wordings[0]));
    expect(sorted(copy.questions)).toEqual(sorted(file.questions));
  });
  it('accepts its own template and requires a file', async () => {
    const preview = await questions.preview(owner, jsonFile(templateFile));
    expect(preview.map((item) => item.status)).toEqual(['new', 'new']);
    await expect(questions.preview(owner)).rejects.toThrow('Choose a JSON file');
  });
  it('adds the preparation data to the full export', async () => {
    const data = await new CrmService(db).exportData(owner);
    expect(data.directions).toHaveLength(systemDirections.length);
    expect(data.technologies).toHaveLength(system.length + 1);
    expect(data.study?.topics).toHaveLength(3);
    expect(data.questions).toHaveLength(await count());
    expect(data.questions[0].variants).not.toHaveLength(0);
  });
});
