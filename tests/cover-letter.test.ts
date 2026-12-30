import { it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { letterDraft } from '../apps/api/src/ai/tasks/letter-draft';
import { runAiTask } from '../apps/api/src/ai/runner';
import { fakeProvider } from '../apps/api/src/ai/providers/fake';
import { letterIssues } from '../apps/api/src/resume-verification';
const data = letterDraft.input.parse({
  applicationId: randomUUID(),
  revision: 2,
  profileRevision: 7,
  headline: 'Developer',
  language: 'en',
  vacancy: {
    company: 'Synthetic company',
    title: 'Engineer',
    description: 'Kubernetes required. alex@example.com',
  },
  facts: [
    {
      factId: randomUUID(),
      kind: 'skill',
      title: 'Development',
      text: 'React and TypeScript',
      context: '',
    },
  ],
});
it.each([
  ['en', 'Hello'],
  ['ru', 'Здравствуйте'],
  ['uk', 'Вітаю'],
])('drafts in %s using only the vacancy and approved evidence', async (language, opening) => {
  let sent = '';
  const { output } = await runAiTask(
    letterDraft,
    { ...data, language },
    {
      route: { provider: 'fake', model: '', fallback: null },
      fallbackRule: 'ask',
      contacts: { email: 'alex@example.com' },
      signal: new AbortController().signal,
      providers: {
        fake: {
          ...fakeProvider,
          async generate(request) {
            sent = request.input;
            return fakeProvider.generate(request);
          },
        },
      },
    },
  );
  expect(sent).not.toMatch(/alex@example|applicationId|profileRevision|factId/);
  expect(sent).toContain('Kubernetes');
  expect(output).toMatchObject({
    language,
    revision: 2,
    issues: [],
    text: expect.stringContaining(opening),
  });
  expect(JSON.stringify(output)).not.toContain('Kubernetes');
});
it('does not mistake ordinary words and the addressed company for claims', () => {
  const content = { headline: data.headline, blocks: data.facts };
  const text =
    'I am ready to go further, learn at every node and spring into work at Fiction Labs.';
  expect(letterIssues(content, text, 'Fiction Labs')).toEqual([]);
  expect(letterIssues(content, 'At Fiction Labs I write code.', 'Fiction Labs')).toEqual([]);
  expect(letterIssues(content, 'I write Go and Spring.').map((i) => i.value)).toEqual([
    'Go',
    'Spring',
  ]);
});
it('never promotes a vacancy requirement into personal evidence', () => {
  const text = 'Worked at Fiction Labs. 27% with Kubernetes.';
  const issues = letterIssues({ headline: data.headline, blocks: data.facts }, text);
  expect(issues.map((i) => i.kind).sort()).toEqual(['employer', 'number', 'technology']);
  expect(letterDraft.check!({ text }, data)).toMatchObject({ text, issues });
});
