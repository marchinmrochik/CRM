import { describe, expect, it } from 'vitest';
import { systemDirections, systemSharedTopics } from '../apps/api/src/preparation/catalog.data';
import { catalogKey, namesInput } from '../apps/api/src/preparation/preparation.domain';
import {
  checkRecords,
  maxFileRecords,
  readQuestionFile,
  templateFile,
} from '../apps/api/src/preparation/question-file';
import { questionQuery, topicGroups, type Catalog } from '../apps/web/lib/preparation';
import { messages } from '../apps/web/lib/translations';

const file = (content: unknown) => Buffer.from(JSON.stringify(content));
const technologies = new Map([['react', 'react-id']]);
const valid = {
  technology: 'react',
  level: 'middle',
  language: 'en',
  wordings: ['What is a hook?'],
  keyPoints: ['A function'],
};
describe('built-in catalog', () => {
  it('has unique permanent keys and names in three languages', () => {
    const entries = [
      ...systemDirections.flatMap((direction) => direction.technologies),
      ...systemSharedTopics,
    ];
    for (const list of [systemDirections, entries]) {
      expect(new Set(list.map((entry) => entry.key)).size).toBe(list.length);
      for (const { key, names } of list) {
        expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(names.every((name) => name.trim())).toBe(true);
      }
    }
    expect(systemDirections).toHaveLength(7);
    expect(systemSharedTopics).toHaveLength(7);
  });
  it('builds readable keys for added entries', () => {
    const taken = new Set(['rust', 'rust-2', 'topic']);
    expect(catalogKey('C++', taken)).toBe('cplusplus');
    expect(catalogKey('F#', taken)).toBe('fsharp');
    expect(catalogKey(' Spring Boot ', taken)).toBe('spring-boot');
    expect(catalogKey('Rust', taken)).toBe('rust-3');
    expect(catalogKey('Тестирование', taken)).toBe('topic-2');
  });
  it('uses one name for the languages that were left empty', () => {
    expect(namesInput.parse({ ru: 'Сети' })).toEqual({
      nameEn: 'Сети',
      nameRu: 'Сети',
      nameUk: 'Сети',
    });
    expect(namesInput.safeParse({ en: ' ' }).success).toBe(false);
  });
});
describe('question file', () => {
  it('reads the template, also with the mark that Windows editors add', () => {
    const content = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), file(templateFile)]);
    expect(readQuestionFile(content)).toEqual(templateFile.questions);
  });
  it.each([
    ['broken JSON', Buffer.from('{'), 'not valid JSON'],
    ['another encoding', Buffer.from('"Привет"', 'utf16le'), 'not valid JSON'],
    ['another document', file({ companies: [] }), 'not a question file'],
    ['a list without a header', file([valid]), 'not a question file'],
    ['a newer format', file({ ...templateFile, version: 2 }), 'not supported'],
    ['an empty list', file({ ...templateFile, questions: [] }), 'no questions'],
    [
      'too many records',
      file({ ...templateFile, questions: Array(maxFileRecords + 1).fill(valid) }),
      'more than 2000',
    ],
  ])('refuses %s', (_name, content, message) => {
    expect(() => readQuestionFile(content)).toThrow(message);
  });
  it('names every wrong field once and explains it in all languages', () => {
    const [record] = checkRecords(
      [
        {
          technology: 7,
          level: 'x',
          language: 'x',
          state: 'x',
          wordings: ['1', '2', '3', '4'],
          keyPoints: ['', ''],
          sourceUrl: 'example.com',
          extra: 1,
        },
      ],
      technologies,
      new Set(),
    );
    expect(record.status).toBe('invalid');
    expect(record.wording).toBe('1');
    expect(record.problems.map((problem) => problem.field).sort()).toEqual([
      'extra',
      'keyPoints',
      'language',
      'level',
      'sourceUrl',
      'state',
      'technology',
      'wordings',
    ]);
    const known = new Set(messages.map(([en]) => en));
    const others = checkRecords([null, valid, valid], technologies, new Set());
    const saved = checkRecords([valid], technologies, new Set(['react-id en what is a hook?']));
    for (const { problems } of [record, ...others, ...saved])
      for (const { message } of problems) expect(known).toContain(message);
    expect(others.map((item) => item.status)).toEqual(['invalid', 'new', 'duplicate']);
    expect(saved[0].status).toBe('duplicate');
  });
});
describe('imported texts', () => {
  const check = (change: object) =>
    checkRecords([{ ...valid, ...change }], technologies, new Set())[0];
  it('joins the lines of a key point, because the editor shows one point per line', () => {
    const { question } = check({ keyPoints: ['First\r\n  part\u2028second', ' Other '] });
    expect(question?.keyPoints).toEqual(['First part second', 'Other']);
    expect(check({ keyPoints: [' \n '] }).status).toBe('invalid');
  });
  it('names the record whose link contains a zero character', () => {
    expect(check({ sourceUrl: 'https://example.com/\0' })).toMatchObject({
      number: 1,
      status: 'invalid',
      problems: [{ field: 'sourceUrl' }],
    });
  });
});
describe('choice of topics', () => {
  const entry = (id: string, change: object = {}) => ({
    id,
    key: id,
    names: { en: id, ru: id, uk: id },
    hidden: false,
    system: true,
    version: 1,
    ...change,
  });
  const technology = (id: string, directionIds: string[], hidden = false) => ({
    ...entry(id, { hidden }),
    shared: !directionIds.length,
    directionIds,
    questions: 0,
  });
  const catalog: Catalog = {
    directions: [entry('web'), entry('old', { hidden: true }), entry('empty')],
    technologies: [
      technology('both', ['web', 'old']),
      technology('retired', ['web'], true),
      technology('legacy', ['old']),
      technology('git', []),
    ],
  };
  const groups = (keep?: Set<string>) =>
    topicGroups(catalog, keep).map((group) => [
      group.direction?.id ?? 'shared',
      ...group.technologies.map((item) => item.id),
    ]);
  it('leaves out hidden and empty entries', () => {
    expect(groups()).toEqual([
      ['web', 'both'],
      ['shared', 'git'],
    ]);
  });
  it('keeps hidden entries that the owner still uses', () => {
    expect(groups(new Set(['retired', 'legacy']))).toEqual([
      ['web', 'both', 'retired'],
      ['old', 'legacy'],
      ['shared', 'git'],
    ]);
  });
  it('writes only the filters that are set', () => {
    const filters = { q: 'a&b', technologyId: '', level: 'junior', language: '', state: '' };
    expect(questionQuery(filters)).toBe('q=a%26b&level=junior');
  });
});
