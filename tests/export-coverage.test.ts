import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** Tables that are exported as a part of another record, by the name of the relation. */
const parts: Record<string, string> = {
  Contact: 'contacts',
  ApplicationEvent: 'events',
  Note: 'notes',
  NextAction: 'actions',
  Interview: 'interviews',
  InterviewBrief: 'brief',
  AskedQuestion: 'asked',
  OperationAttempt: 'attempts',
  DirectionTechnology: 'technologies',
  StudyTopic: 'topics',
  QuestionVariant: 'variants',
  QuestionJobTopic: 'topics',
  MockTurn: 'turns',
};
/** Nothing that the owner wrote: sign-ins, the state of the worker, times of notifications. */
const internal = ['Session', 'WorkerHeartbeat', 'SentNotification'];

it('the export holds every table with data of the owner', () => {
  const tables = [...read('apps/api/prisma/schema.prisma').matchAll(/^model (\w+)/gm)].map(
    ([, name]) => name,
  );
  const service = read('apps/api/src/crm.service.ts');
  const source = service.slice(service.indexOf('async exportData('));
  expect(tables.length).toBeGreaterThan(30);
  const missing = tables.filter((name) => {
    const own = `tx.${name[0].toLowerCase()}${name.slice(1)}.`;
    return (
      !internal.includes(name) &&
      !source.includes(own) &&
      !(parts[name] && new RegExp(`\\b${parts[name]}: (?:true|\\{)`).test(source))
    );
  });
  expect(missing).toEqual([]);
});
