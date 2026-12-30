import { afterEach, describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { z } from '../apps/api/node_modules/zod';
import { AiError, aiFailures, InvalidAnswer } from '../apps/api/src/ai/errors';
import { fixtures } from '../apps/api/src/ai/fixtures';
import { outputJsonSchema } from '../apps/api/src/ai/output-schema';
import type { AiProvider, AiRequest, AiProviders } from '../apps/api/src/ai/provider';
import { fakeProvider } from '../apps/api/src/ai/providers/fake';
import { noProvider } from '../apps/api/src/ai/providers/none';
import {
  aiRoutingSchema,
  overallState,
  routeFor,
  repairAiRouting,
  taskState,
  type WorkerAi,
} from '../apps/api/src/ai/routing';
import { runAiTask, shorten } from '../apps/api/src/ai/runner';
import { defineAiTask, type AiTask } from '../apps/api/src/ai/task';
import { aiTasks, type AiTaskId } from '../apps/api/src/ai/tasks';
import { messages } from '../apps/web/lib/translations';

const task = defineAiTask({
  id: 'test.echo',
  input: z.object({ text: z.string() }),
  output: z.object({ words: z.array(z.string().max(20)) }).strict(),
  prompt: (input, cut) => ({
    instructions: 'Synthetic instructions.',
    data: { text: cut(input.text, 200) },
  }),
  limits: { seconds: 0.2, inputChars: 500, outputTokens: 100 },
  check(output) {
    if (output.words.includes('invented')) throw new InvalidAnswer('The word was invented.');
    return { words: output.words.filter((word) => word !== 'unusable') };
  },
});
const provider = (generate: AiProvider['generate']): AiProvider => ({
  status: () => 'ready',
  generate,
});
const answers = (...values: unknown[]) => {
  const requests: AiRequest[] = [];
  return {
    requests,
    provider: provider(async (request) => {
      requests.push(request);
      const value = values[requests.length - 1];
      if (value instanceof Error) throw value;
      return value;
    }),
  };
};
const run = (
  providers: AiProviders,
  options: Partial<Parameters<typeof runAiTask>[2]> = {},
  input: unknown = { text: 'Private vacancy' },
) =>
  runAiTask(task, input, {
    route: { provider: 'openai-api', model: '', fallback: null },
    fallbackRule: 'ask',
    contacts: {},
    providers,
    signal: new AbortController().signal,
    ...options,
  });
const good = { words: ['fine'] };
afterEach(() => vi.restoreAllMocks());

describe('AI task runner', () => {
  it('validates the answer and lets the task drop unusable items', async () => {
    const { provider } = answers({ words: ['fine', 'unusable'] });
    const result = await run({ 'openai-api': provider });
    expect(result).toEqual({
      output: good,
      details: { provider: 'openai-api', model: '', repaired: false, shortened: null },
    });
  });
  it.each([
    ['breaks the schema', { words: 'fine' }, 'words'],
    ['breaks a domain rule', { words: ['invented'] }, 'invented'],
    ['is not readable', new InvalidAnswer('not JSON'), 'not JSON'],
    ['is too long', { words: Array(9000).fill('twenty-characters-xx') }, 'too long'],
    ['has a null character', { words: ['\u0000'] }, 'broken characters'],
    ['has half of a character', { words: ['a\uD83D'] }, 'broken characters'],
  ])('asks once more when the answer %s', async (_, bad, problem) => {
    const { provider, requests } = answers(bad, good);
    const result = await run({ 'openai-api': provider });
    expect(result.output).toEqual(good);
    expect(result.details.repaired).toBe(true);
    expect(requests).toHaveLength(2);
    expect(requests[0].input).not.toContain('rejectedAnswerProblem');
    expect(JSON.parse(requests[1].input).rejectedAnswerProblem).toContain(problem);
  });
  it('gives up after one repair attempt', async () => {
    const { provider, requests } = answers('bad', 'bad', good);
    await expect(run({ 'openai-api': provider })).rejects.toMatchObject({
      code: 'AI_INVALID_OUTPUT',
    });
    expect(requests).toHaveLength(2);
  });
  it('stops at the time limit even when the provider ignores the signal', async () => {
    let signal: AbortSignal | undefined;
    const stuck = provider((request) => {
      signal = request.signal;
      return new Promise(() => {});
    });
    await expect(run({ 'openai-api': stuck })).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    expect(signal?.aborted).toBe(true);
  });
  it('stops when the owner cancels and does not start after that', async () => {
    const controller = new AbortController();
    const generate = vi.fn(() => {
      queueMicrotask(() => controller.abort());
      return new Promise(() => {});
    });
    const providers = { 'openai-api': provider(generate) };
    for (let i = 0; i < 2; i++)
      await expect(run(providers, { signal: controller.signal })).rejects.toMatchObject({
        code: 'AI_FAILED',
      });
    expect(generate).toHaveBeenCalledTimes(1);
  });
  it('replaces unexpected errors with a safe one', async () => {
    const { provider } = answers(new Error('Private vacancy inside an error'));
    await expect(run({ 'openai-api': provider })).rejects.toMatchObject({
      code: 'AI_FAILED',
      message: aiFailures.AI_FAILED.message,
    });
  });
  it('rejects invalid saved input and text that stays too long', async () => {
    const { provider, requests } = answers(good);
    await expect(run({ 'openai-api': provider }, {}, { text: 1 })).rejects.toMatchObject({
      code: 'AI_INPUT_INVALID',
      retryable: false,
    });
    const greedy: AiTask<{ text: string }, { words: string[] }> = {
      ...task,
      prompt: (input) => ({ instructions: '', data: input }),
    };
    await expect(
      runAiTask(
        greedy,
        { text: 'x'.repeat(501) },
        {
          route: { provider: 'openai-api', model: '', fallback: null },
          fallbackRule: 'ask',
          contacts: {},
          providers: { 'openai-api': provider },
          signal: new AbortController().signal,
        },
      ),
    ).rejects.toMatchObject({ code: 'AI_INPUT_TOO_LONG', retryable: false });
    expect(requests).toHaveLength(0);
  });
  it('never writes prompts or answers to the log or to an error', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => {}),
    );
    await run({ 'openai-api': answers('Private answer', good).provider });
    const error = await run({
      'openai-api': answers('Private answer', { 'Private answer': 1 }).provider,
    }).catch((e: Error) => e);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(AiError);
    expect(JSON.stringify({ ...(error as Error), text: String(error) })).not.toContain('Private');
    expect((error as Error).cause).toBeUndefined();
  });
});
describe('shortening', () => {
  it('leaves short text alone and marks what it cut', async () => {
    expect(shorten('short', 200)).toBe('short');
    const { provider, requests } = answers(good);
    const text = `START ${'x'.repeat(5000)} END`;
    const { details } = await run({ 'openai-api': provider }, {}, { text });
    const sent = JSON.parse(requests[0].input).text as string;
    expect(sent.length).toBeLessThanOrEqual(200);
    expect(sent).toMatch(/^START .*\n\[\.\.\. 5010 characters in total.*\]\n.* END$/s);
    expect(details.shortened).toEqual({ originalChars: 5010, sentChars: sent.length });
  });
  it('never leaves half of a character', () => {
    for (const limit of [200, 201, 202, 203])
      expect(shorten('😀'.repeat(500), limit)).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
      );
  });
});
describe('contact details', () => {
  const contacts = {
    name: 'Alex Morgan',
    email: 'alex.morgan@example.com',
    phone: '+380 44 123 45 67',
    location: 'Synthetic City, Testland',
    website: 'https://alex.example.com/',
  };
  const send = async (text: string, own: typeof contacts | object = contacts) => {
    const { provider, requests } = answers(good);
    const long: AiTask<{ text: string }, { words: string[] }> = {
      ...task,
      prompt: (input) => ({ instructions: `Rules. ${input.text}`, data: { nested: [input] } }),
      limits: { ...task.limits, inputChars: 100000 },
    };
    await runAiTask(
      long,
      { text },
      {
        route: { provider: 'openai-api', model: '', fallback: null },
        fallbackRule: 'ask',
        contacts: own,
        providers: { 'openai-api': provider },
        signal: new AbortController().signal,
      },
    );
    expect(requests[0].instructions).toContain(JSON.parse(requests[0].input).nested[0].text);
    return JSON.parse(requests[0].input).nested[0].text as string;
  };
  it.each([
    'Alex Morgan',
    'MORGAN  Alex',
    'Alex.Morgan@Example.com',
    '+380441234567',
    '(044) 123-45-67',
    '044 123 45 67',
    'synthetic city, testland',
    'alex.example.com',
  ])('hides the profile value written as %s', async (value) => {
    expect(await send(`Before ${value}; after`)).toBe('Before [contact-1]; after');
  });
  it.each([
    'someone.else+cv@mail.example.org',
    'https://portfolio.example.org/me?a=1',
    'www.example.org/me',
    'linkedin.com/in/someone',
    'github.com/someone',
    'someone.github.io/cv',
    't.me/someone',
    '+1 (555) 123-4567',
    '+49 151 2345 6789',
    '(555) 123-4567',
    '555-123-4567',
    '0671234567',
    '8 (916) 123-45-67',
    '8 916 123 45 67',
  ])('hides the obvious contact %s without a profile', async (value) => {
    const text = await send(`Before ${value}, after`, {});
    expect(text).toMatch(/^Before (8 )?\[contact-1\], after$/);
  });
  it.each([
    '2020-10-12, 12.10.2020, 2020 - 2026, 2014-2016 and 10/2020-12/2024',
    'Award (2019) 2020-2021, (2020) 100 000 000',
    'Node.js 24.1.0, 1.2.3.4, react@18.2.0, @nestjs/common@12.7.4, C++20, ASP.NET',
    '$100,000 - $150,000, 100 000-150 000 UAH, 1 000 000, 120000-150000, +50%',
    'CI/CD, TCP/IP, 99.99% of 1,200,000,000 requests, ISO 27001, RFC 9110',
    'Contact us in the US office. Will may join.',
    '00000000-0000-4000-8000-000000000001',
  ])('leaves %s alone', async (text) => {
    expect(await send(text, { name: '', location: 'Remote', phone: '', email: null })).toBe(text);
    expect(await send(text)).toBe(text);
  });
  it('compares short values exactly', async () => {
    expect(await send('Contact us in the US.', { location: 'US' })).toBe(
      'Contact us in the [contact-1].',
    );
  });
  it('puts the original text back before the answer is checked', async () => {
    const requests: AiRequest[] = [];
    const source = 'Built a.b@example.com, see [contact-1]';
    const echo = defineAiTask({
      ...task,
      check(output: { words: string[] }, input: { text: string }) {
        if (output.words.join() !== input.text) throw new InvalidAnswer(`Not ${input.text}`);
        return output;
      },
      output: z.object({ words: z.array(z.string()) }).strict(),
    });
    const { output, details } = await runAiTask(
      echo,
      { text: source },
      {
        route: { provider: 'openai-api', model: '', fallback: null },
        fallbackRule: 'ask',
        contacts,
        providers: {
          'openai-api': provider(async (request) => {
            requests.push(request);
            return { words: [requests.length === 1 ? 'wrong' : JSON.parse(request.input).text] };
          }),
        },
        signal: new AbortController().signal,
      },
    );
    expect(output.words).toEqual([source]);
    expect(details.repaired).toBe(true);
    expect(requests).toHaveLength(2);
    expect(JSON.stringify(requests)).not.toContain('a.b@example.com');
    expect(requests[0].instructions).toContain('copy them unchanged');
  });
  it('hides a contact that the shortening would cut in half', async () => {
    for (let shift = 0; shift < 30; shift++) {
      const { provider, requests } = answers(good);
      const text = `${'x'.repeat(75 + shift)} ${contacts.email} ${'y'.repeat(400)}`;
      const { details } = await run({ 'openai-api': provider }, { contacts }, { text });
      expect(requests[0].input).not.toMatch(/alex|morgan|example/i);
      expect(details.shortened!.originalChars).toBe(text.length);
    }
  });
});
describe('choice of the provider', () => {
  const route = {
    provider: 'openai-api' as const,
    model: '',
    fallback: { provider: 'fake' as const, model: 'second' },
  };
  it('uses the fallback by itself only when the owner allowed it', async () => {
    const second = answers(good, good);
    const providers = () => ({
      'openai-api': answers(new AiError('AI_LIMIT')).provider,
      fake: second.provider,
    });
    await expect(run(providers(), { route })).rejects.toMatchObject({ code: 'AI_LIMIT' });
    expect(second.requests).toHaveLength(0);
    const { details } = await run(providers(), { route, fallbackRule: 'automatic' });
    expect(details).toMatchObject({ provider: 'fake', model: 'second' });
    const chosen = await run(providers(), { route, chosenFallback: 'fake' });
    expect(chosen.details.provider).toBe('fake');
  });
  it('sends nothing when the chosen fallback is no longer the fallback', async () => {
    const primary = answers(good);
    const second = answers(good);
    const providers = { 'openai-api': primary.provider, fake: second.provider };
    for (const changed of [
      { ...route, fallback: null },
      {
        provider: 'fake' as const,
        model: '',
        fallback: { ...route, provider: 'openai-api' as const },
      },
    ])
      await expect(
        run(providers, { route: changed, chosenFallback: 'fake', fallbackRule: 'automatic' }),
      ).rejects.toMatchObject({ code: 'AI_FALLBACK_CHANGED', automatic: false });
    expect([...primary.requests, ...second.requests]).toHaveLength(0);
  });
  it('does not fall back after a refusal and reports the first failure when both fail', async () => {
    const second = answers(new AiError('AI_TIMEOUT'));
    const attempt = (code: 'AI_REFUSED' | 'AI_LIMIT') =>
      run(
        { 'openai-api': answers(new AiError(code)).provider, fake: second.provider },
        { route, fallbackRule: 'automatic' },
      );
    await expect(attempt('AI_REFUSED')).rejects.toMatchObject({ code: 'AI_REFUSED' });
    expect(second.requests).toHaveLength(0);
    await expect(attempt('AI_LIMIT')).rejects.toMatchObject({ code: 'AI_LIMIT' });
    expect(second.requests).toHaveLength(1);
  });
  it('reports a missing provider and AI that is off', async () => {
    await expect(run({})).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    await expect(
      run({ none: noProvider }, { route: { provider: 'none', model: '', fallback: null } }),
    ).rejects.toMatchObject({ code: 'AI_OFF' });
  });
  it('prefers the route of the task, then the common one, then the environment', () => {
    const routing = aiRoutingSchema.parse({});
    expect(routing).toEqual({ fallbackRule: 'ask', all: null, tasks: {} });
    expect(routeFor(routing, 'resume.analyze', 'openai-api').provider).toBe('openai-api');
    const common = aiRoutingSchema.parse({ all: { provider: 'none' } });
    expect(routeFor(common, 'resume.analyze', 'openai-api').provider).toBe('none');
    const own = aiRoutingSchema.parse({
      ...common,
      tasks: { 'resume.analyze': { provider: 'fake' } },
    });
    expect(routeFor(own, 'resume.analyze', 'none').provider).toBe('fake');
  });
  it.each([
    { all: { provider: 'unknown' } },
    { all: { provider: 'fake', fallback: { provider: 'fake' } } },
    { all: { provider: 'fake', fallback: { provider: 'none' } } },
    { tasks: { 'unknown.task': { provider: 'none' } } },
    { apiKey: 'must not be stored here' },
  ])('rejects the route %j', (value) => {
    expect(aiRoutingSchema.safeParse(value).success).toBe(false);
  });
  it.each([
    [{ all: { provider: 'none' }, tasks: { 'old.task': { provider: 'openai-api' } } }, 'none'],
    [
      { all: { provider: 'openai-api' }, tasks: { 'old.task': { provider: 'none' } } },
      'openai-api',
    ],
    [{ all: { provider: 'removed' } }, 'none'],
    [{ all: { provider: 'openai-api', fallback: { provider: 'removed' } } }, 'openai-api'],
    [
      { all: { provider: 'openai-api' }, tasks: { 'resume.analyze': { provider: 'removed' } } },
      'none',
    ],
    [{ tasks: { 'resume.analyze': { provider: 'openai-api' }, 'old.task': {} } }, 'openai-api'],
    [{ tasks: { 'old.task': { provider: 'none' } } }, 'none'],
    [{ fallbackRule: 'removed' }, 'none'],
    ['text', 'none'],
    [null, 'none'],
  ])('reads the outdated route %j without opening a provider', (stored, expected) => {
    expect(aiRoutingSchema.safeParse(stored).success).toBe(false);
    const repaired = repairAiRouting(stored);
    expect(routeFor(repaired, 'resume.analyze', 'openai-api')).toMatchObject({
      provider: expected,
      fallback: null,
    });
    expect(aiRoutingSchema.parse(repaired)).toEqual(repaired);
  });
  it('tells whether a task can run', () => {
    const ai: WorkerAi = {
      defaultProvider: 'none',
      providers: { none: 'ready', 'openai-api': 'needs_model', fake: 'not_configured' },
    };
    const state = (all: unknown) => {
      const routing = aiRoutingSchema.parse({ all });
      return [
        taskState(routeFor(routing, 'resume.analyze', ai.defaultProvider), ai),
        overallState(routing, ai),
      ];
    };
    expect(state(null)).toEqual(['off', 'disabled']);
    expect(state({ provider: 'openai-api' })).toEqual(['not_configured', 'configuration_required']);
    expect(state({ provider: 'openai-api', model: 'm' })).toEqual(['ready', 'configured']);
    expect(state({ provider: 'fake', fallback: { provider: 'openai-api', model: 'm' } })).toEqual([
      'ready',
      'configured',
    ]);
  });
});
describe('test provider', () => {
  const factId = randomUUID();
  const samples: Record<keyof typeof fixtures, unknown> = {
    'questions.generate': {
      technologyId: randomUUID(),
      topic: 'React',
      level: 'middle',
      language: 'ru',
      count: 5,
      covered: ['Hooks'],
      existing: ['Что такое хук?'],
    },
    'interview.turn': {
      position: 2,
      questionLimit: 5,
      title: 'React Engineer',
      description: 'React required.',
      level: 'middle',
      language: 'en',
      topics: ['React'],
      mayFollowUp: true,
      turns: [
        { topic: 'React', followUp: false, question: 'What is a key?', answer: 'A follow-up' },
      ],
    },
    'interview.report': {
      title: 'React Engineer',
      level: 'middle',
      language: 'en',
      turns: [
        {
          position: 1,
          topic: 'React',
          question: 'What is a key?',
          keyPoints: ['Identity'],
          answer: 'strong',
        },
      ],
    },
    'english.review': {
      level: 'B2',
      explainIn: 'ru',
      answers: [{ number: 1, question: 'Tell me about yourself.', text: 'I has a plan.' }],
    },
    'interview.debrief': {
      title: 'React Engineer',
      level: 'middle',
      explainIn: 'ru',
      topics: ['React'],
      questions: [{ number: 1, question: 'What is a key in React?', answer: 'It names an item.' }],
    },
    'answer.grade': {
      question: 'What is a key?',
      level: 'junior',
      keyPoints: ['Identity', 'Stable between renders'],
      answer: 'It names an item.',
    },
    'letter.draft': {
      applicationId: randomUUID(),
      revision: 0,
      profileRevision: 1,
      language: 'en',
      headline: 'Developer',
      vacancy: { title: 'Developer', company: 'Example', description: 'React required.' },
      facts: [{ factId, kind: 'skill', title: 'Skills', text: 'React', context: '' }],
    },
    'resume.tailor': {
      draftId: randomUUID(),
      revision: 0,
      profileRevision: 1,
      vacancy: { title: 'Engineer', description: 'React required. Kubernetes preferred.' },
      facts: [{ factId, kind: 'skill', title: 'Skills', text: 'React', context: '' }],
    },
    'resume.import': { text: 'Skills: TypeScript' },
    'vacancy.parse': {
      description:
        'Title: Senior Role\nCompany: Example\nRequired: Permit\nLevel: Senior\nLocation: Remote\nReact 4500 EUR/month',
    },
    'resume.analyze': {
      draftId: randomUUID(),
      revision: 0,
      profileRevision: 1,
      profile: {
        name: 'Synthetic Candidate',
        headline: '',
        email: '',
        phone: '',
        location: '',
        website: '',
        facts: [{ id: factId, kind: 'skill', title: 'Skills', text: 'React', approved: true }],
      },
      content: {
        headline: '',
        blocks: [{ factId, kind: 'skill', title: 'Skills', context: '', text: 'React' }],
      },
      vacancy: { description: 'React required.\nRemote.' },
    },
  };
  const fake = (id: AiTaskId, model: string, signal = new AbortController().signal) =>
    runAiTask(aiTasks[id] as AiTask, samples[id], {
      route: { provider: 'fake', model, fallback: null },
      fallbackRule: 'ask',
      contacts: {},
      providers: { fake: fakeProvider },
      signal,
    });
  it.each(Object.keys(aiTasks) as AiTaskId[])('has a valid prepared answer for %s', async (id) => {
    expect(aiTasks[id].id).toBe(id);
    const first = await fake(id, '');
    expect(first.details.repaired).toBe(false);
    expect((await fake(id, '')).output).toEqual(first.output);
  });
  it.each([
    ['unavailable', 'AI_UNAVAILABLE'],
    ['limit', 'AI_LIMIT'],
    ['timeout', 'AI_TIMEOUT'],
    ['refused', 'AI_REFUSED'],
    ['not-configured', 'AI_NOT_CONFIGURED'],
    ['invalid', 'AI_INVALID_OUTPUT'],
  ])('simulates %s', async (model, code) => {
    await expect(fake('resume.analyze', model)).rejects.toMatchObject({ code });
  });
  it('simulates a repaired answer and an answer that never comes', async () => {
    expect((await fake('resume.analyze', 'invalid-once')).details.repaired).toBe(true);
    const controller = new AbortController();
    const slow = fake('resume.analyze', 'slow', controller.signal);
    controller.abort();
    await expect(slow).rejects.toBeInstanceOf(AiError);
  });
});
describe('contract of every AI task', () => {
  // Providers with strict structured output accept only closed objects with required fields.
  function closed(node: Record<string, unknown>, path: string) {
    expect(node.type ?? node.anyOf, path).toBeTruthy();
    if (node.properties) {
      expect(node.additionalProperties, path).toBe(false);
      expect(node.required, path).toEqual(Object.keys(node.properties));
      for (const [key, value] of Object.entries(node.properties)) closed(value, `${path}.${key}`);
    }
    if (node.items) closed(node.items as Record<string, unknown>, `${path}[]`);
    for (const option of (node.anyOf as Record<string, unknown>[]) ?? []) closed(option, path);
  }
  it.each(Object.values(aiTasks))('$id has an output schema for every provider', (item) => {
    const schema = outputJsonSchema(item.output);
    expect(schema.type).toBe('object');
    closed(schema, item.id);
  });
  it('drops limits that providers do not support and keeps the structure', () => {
    const schema = z
      .object({ a: z.union([z.string().min(1), z.null()]), b: z.array(z.uuid()).max(3) })
      .strict();
    expect(outputJsonSchema(schema)).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['a', 'b'],
      properties: {
        a: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        b: { type: 'array', items: { type: 'string' } },
      },
    });
  });
  it('keeps every variant and every named part of the structure', () => {
    const named = z.object({ text: z.string() }).strict().meta({ id: 'Named' });
    const schema = z
      .object({
        item: z.discriminatedUnion('kind', [
          z.object({ kind: z.literal('a'), one: named }).strict(),
          z.object({ kind: z.literal('b'), two: z.array(named) }).strict(),
        ]),
      })
      .strict();
    const text = {
      type: 'object',
      additionalProperties: false,
      required: ['text'],
      properties: { text: { type: 'string' } },
    };
    const variant = (kind: string, field: string, value: unknown) => ({
      type: 'object',
      additionalProperties: false,
      required: ['kind', field],
      properties: { kind: { type: 'string', const: kind }, [field]: value },
    });
    const result = outputJsonSchema(schema);
    expect(result.properties).toEqual({
      item: {
        anyOf: [variant('a', 'one', text), variant('b', 'two', { type: 'array', items: text })],
      },
    });
    closed(result, 'variants');
  });
  it.each([
    ['tuple', z.tuple([z.string(), z.number()])],
    ['record', z.record(z.string(), z.string().max(5))],
    ['unknown value', z.unknown()],
    ['intersection', z.string().and(z.string().min(2))],
    ['optional field', z.object({ a: z.string().optional() })],
    ['open object', z.looseObject({ a: z.string() })],
  ])('refuses a schema with %s instead of losing it', (_, value) => {
    expect(() => outputJsonSchema(z.object({ value }))).toThrow('Unsupported output schema');
  });
  it('has every failure text in all interface languages', () => {
    const translated = new Set(messages.map(([english]) => english));
    for (const { message } of Object.values(aiFailures)) expect(translated).toContain(message);
  });
});
