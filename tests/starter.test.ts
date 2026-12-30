import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runAiTask } from '../apps/api/src/ai/runner';
import { aiTasks, type AiTaskId } from '../apps/api/src/ai/tasks';
import type { AiTask } from '../apps/api/src/ai/task';
import { demoProfile, demoVacancies, vacancyText } from '../apps/api/src/demo/demo.data';
import { demoProvider, demoTasks } from '../apps/api/src/demo/demo.provider';
import { systemDirections, systemSharedTopics } from '../apps/api/src/preparation/catalog.data';
import { checkRecords, readQuestionFile } from '../apps/api/src/preparation/question-file';
import { profileSchema } from '../apps/api/src/resume.domain';
import { fullStackTopics } from '../apps/web/lib/preparation';

const technologies = new Map(
  [...systemDirections.flatMap((item) => item.technologies), ...systemSharedTopics].map(
    ({ key }) => [key, key],
  ),
);
describe('questions of the project', () => {
  const file = readFileSync(new URL('../apps/api/questions/core.json', import.meta.url));
  const records = checkRecords(readQuestionFile(file), technologies, new Set());
  it('are valid, approved and different from each other', () => {
    expect(records.filter((record) => record.status !== 'new')).toEqual([]);
    expect(new Set(records.map(({ question }) => question?.state))).toEqual(new Set(['approved']));
  });
  it('cover every topic of the ready set in three languages', () => {
    const count = (technology: string, language: string) =>
      records.filter(
        ({ question }) =>
          question?.technologyId === technology &&
          question.language === language &&
          question.level === 'senior',
      ).length;
    for (const topic of fullStackTopics) {
      expect(count(topic, 'ru'), topic).toBeGreaterThan(0);
      expect(count(topic, 'uk'), topic).toBe(count(topic, 'ru'));
      expect(count(topic, 'en'), topic).toBe(count(topic, 'ru'));
    }
  });
});
describe('prepared answers of the demo', () => {
  const facts = profileSchema
    .parse(demoProfile)
    .facts.map(({ id, kind, title, context, text }) => ({
      factId: id,
      kind,
      title,
      context,
      text,
    }));
  const run = async (task: AiTaskId, input: unknown) =>
    (
      await runAiTask(aiTasks[task] as AiTask, input, {
        route: { provider: 'demo', model: '', fallback: null },
        fallbackRule: 'ask',
        contacts: {} as never,
        providers: { demo: demoProvider },
        signal: new AbortController().signal,
      })
    ).output as Record<string, unknown>;
  it.each(Object.values(demoVacancies))('pass the usual checks: $title', async (vacancy) => {
    const description = vacancyText(vacancy);
    expect(await run('vacancy.parse', { description })).toMatchObject({
      title: vacancy.title,
      company: vacancy.company,
      level: vacancy.level,
      salary: { amount: vacancy.salary, currency: 'EUR' },
    });
    const id = crypto.randomUUID();
    // Nothing is dropped as invented, and only the gap has no evidence.
    const proposal = await run('resume.tailor', {
      draftId: id,
      revision: 0,
      profileRevision: 1,
      vacancy: { title: vacancy.title, description },
      facts,
    });
    expect(proposal).toMatchObject({ skipped: 0, kept: 0 });
    expect(proposal.headline).toMatchObject({ text: vacancy.headline.text });
    expect(
      (proposal.requirements as { state: string }[]).filter(({ state }) => state === 'unsupported'),
    ).toHaveLength(1);
    const letter = await run('letter.draft', {
      applicationId: id,
      revision: 0,
      profileRevision: 1,
      language: 'en',
      vacancy: { title: vacancy.title, company: vacancy.company, description },
      headline: 'Software Engineer',
      facts,
    });
    expect(letter.issues).toEqual([]);
  });
  it('exist only for a part of the tasks', () => {
    expect(demoTasks).not.toContain('questions.generate');
  });
});
