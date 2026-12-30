import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { resumeTailor, validateProposal } from '../apps/api/src/ai/tasks/resume-tailor';
import { runAiTask } from '../apps/api/src/ai/runner';
import { fakeProvider } from '../apps/api/src/ai/providers/fake';
const factId = randomUUID(),
  summaryId = randomUUID();
const input = resumeTailor.input.parse({
  draftId: randomUUID(),
  revision: 2,
  profileRevision: 5,
  vacancy: { title: 'Developer', description: 'React required. Kubernetes preferred.' },
  facts: [
    { factId, kind: 'skill', title: 'Skills', context: '', text: 'React, HTML and CSS.' },
    {
      factId: summaryId,
      kind: 'summary',
      title: 'Developer',
      context: '',
      text: 'Built user interfaces.',
    },
  ],
});
it('preserves valid pieces and order when some references, quotes and wording fail independently', () => {
  const skill = { factId, text: 'React, CSS' };
  const requirement = {
    kind: 'mandatory',
    state: 'supported',
    quote: 'React required.',
    factIds: [factId],
  };
  const gap = { ...requirement, state: 'unsupported', factIds: [], quote: 'Kubernetes preferred.' };
  const partial = resumeTailor.output.parse({
    headline: { factId: summaryId, text: 'Developer' },
    blocks: [
      { factId, text: 'Kubernetes' },
      { factId: summaryId, text: 'Built interfaces.' },
      { broken: true },
      skill,
      skill,
      { factId: randomUUID(), text: 'React' },
    ],
    requirements: [
      { ...requirement, quote: 'not present' },
      requirement,
      { ...gap, factIds: [factId] },
      gap,
      {},
      requirement,
    ],
  });
  const result = validateProposal(partial, input);
  expect(result).toMatchObject({
    revision: 2,
    skipped: 8,
    kept: 1,
    headline: { factId: summaryId, text: 'Developer' },
    blocks: [
      { factId, text: 'React, HTML and CSS.', newWords: [] },
      { factId: summaryId, text: 'Built interfaces.', newWords: [] },
    ],
    requirements: [requirement, gap],
  });
  expect(JSON.stringify(result.blocks)).not.toContain('Kubernetes');
  expect(
    validateProposal({ ...partial, headline: { factId, text: 'Kubernetes' } }, input).headline,
  ).toBeNull();
});
it('sends only the vacancy and cited evidence with detected contacts hidden', async () => {
  let sent = '';
  const raw = {
    ...input,
    vacancy: {
      title: 'Developer',
      description: 'React required. Alex Morgan alex@example.com +1 202 555 0113',
    },
  };
  await runAiTask(resumeTailor, raw, {
    route: { provider: 'fake', model: '', fallback: null },
    contacts: { name: 'Alex Morgan' },
    providers: {
      fake: {
        ...fakeProvider,
        async generate(request) {
          sent = request.input;
          return fakeProvider.generate(request);
        },
      },
    },
    signal: new AbortController().signal,
    fallbackRule: 'ask',
  });
  expect(Object.keys(JSON.parse(sent)).sort()).toEqual(['facts', 'vacancy']);
  expect(sent).not.toMatch(/alex|Morgan|example\.com|202 555|draftId|profileRevision/i);
  expect(sent).toContain('React');
});

it('accepts other wording and names the words the owner has to check', () => {
  const partial = resumeTailor.output.parse({
    headline: { factId: summaryId, text: 'React developer' },
    blocks: [{ factId: summaryId, text: 'Developed accessible user interfaces.' }],
    requirements: [],
  });
  expect(validateProposal(partial, input)).toMatchObject({
    skipped: 0,
    kept: 0,
    headline: { text: 'React developer', newWords: [] },
    blocks: [{ text: 'Developed accessible user interfaces.', newWords: ['accessible'] }],
  });
});
it('keeps the wording of the fact when a unit was changed', () => {
  const facts = [{ ...input.facts[0], text: 'Managed 12 users' }];
  const partial = resumeTailor.output.parse({
    headline: null,
    blocks: [{ factId, text: '12%' }],
    requirements: [],
  });
  expect(validateProposal(partial, { ...input, facts })).toMatchObject({
    kept: 1,
    blocks: [{ factId, text: 'Managed 12 users' }],
  });
});
