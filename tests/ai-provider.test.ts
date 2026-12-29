import { describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { childEnvironment } from '../apps/api/src/ai/child-environment';
import { InvalidAnswer } from '../apps/api/src/ai/errors';
import { outputJsonSchema } from '../apps/api/src/ai/output-schema';
import type { AiRequest } from '../apps/api/src/ai/provider';
import { OpenAiProvider } from '../apps/api/src/ai/providers/openai-api';
import { runAiTask } from '../apps/api/src/ai/runner';
import {
  analysisInputSchema,
  analysisSchema,
  resumeAnalysis,
} from '../apps/api/src/ai/tasks/resume-analysis';
import { profileSchema, fromProfile } from '../apps/api/src/resume.domain';
const factId = randomUUID();
const profile = profileSchema.parse({
  name: 'Private candidate',
  headline: 'Engineer',
  email: 'private@example.com',
  phone: 'private-phone',
  website: '',
  location: 'Private city',
  facts: [
    { id: factId, kind: 'skill', title: 'Skills', text: 'React', approved: true },
    {
      id: randomUUID(),
      kind: 'skill',
      title: 'Unapproved',
      text: 'Unapproved-secret',
      approved: false,
    },
  ],
});
const input = analysisInputSchema.parse({
  draftId: randomUUID(),
  revision: 1,
  profileRevision: 1,
  profile,
  content: fromProfile(profile),
  vacancy: { description: 'React required' },
});
const request: AiRequest = {
  task: 'resume.analyze',
  instructions: 'Synthetic instructions',
  input: '{}',
  schema: outputJsonSchema(analysisSchema),
  model: '',
  outputTokens: 100,
  signal: new AbortController().signal,
};
const completed = (content: unknown) =>
  Response.json({ status: 'completed', output: [{ content: [content] }] });
const respond = (response: Response) =>
  new OpenAiProvider('test-only-key', 'test-model', async () => response).generate(request);
const empty = { requirements: [], suggestions: [] };

describe('OpenAI adapter without network or API keys', () => {
  it('reports what is missing before a request is spent', () => {
    expect(new OpenAiProvider('', 'model').status()).toBe('not_configured');
    expect(new OpenAiProvider('key', '').status()).toBe('needs_model');
    expect(new OpenAiProvider('key', 'model').status()).toBe('ready');
  });
  it('sends one structured request, omits contacts and unapproved facts and turns storage off', async () => {
    const fetcher = vi
      .fn()
      .mockImplementation(async () =>
        completed({ type: 'output_text', text: JSON.stringify(empty) }),
      );
    const { output, details } = await runAiTask(resumeAnalysis, input, {
      route: { provider: 'openai-api', model: '', fallback: null },
      fallbackRule: 'ask',
      contacts: {},
      providers: { 'openai-api': new OpenAiProvider('test-only-key', 'test-model', fetcher) },
      signal: request.signal,
    });
    expect(output).toEqual(empty);
    expect(details).toMatchObject({ provider: 'openai-api', repaired: false, shortened: null });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(options.redirect).toBe('error');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({ model: 'test-model', store: false, max_output_tokens: 5000 });
    expect(body.text.format).toMatchObject({ type: 'json_schema', strict: true });
    expect(body.text.format.name).toMatch(/^[a-z_]+$/);
    expect(body.input).toContain('React required');
    for (const value of [
      'Private candidate',
      'private@example.com',
      'private-phone',
      'Private city',
      'Unapproved-secret',
    ])
      expect(options.body).not.toContain(value);
  });
  it('prefers the model chosen for the task', async () => {
    const fetcher = vi.fn().mockResolvedValue(completed({ type: 'output_text', text: '{}' }));
    await new OpenAiProvider('key', 'default', fetcher).generate({ ...request, model: 'chosen' });
    expect(JSON.parse(fetcher.mock.calls[0][1].body).model).toBe('chosen');
  });
  it.each([
    [429, 'AI_LIMIT', false],
    [500, 'AI_UNAVAILABLE', true],
    [401, 'AI_NOT_CONFIGURED', false],
    [404, 'AI_NOT_CONFIGURED', false],
    [400, 'AI_FAILED', false],
  ])('classifies HTTP %s without keeping the provider text', async (status, code, automatic) => {
    const error = await respond(new Response('private provider detail', { status })).catch(
      (e) => e,
    );
    expect(error).toMatchObject({ code, automatic, retryable: true });
    expect(error.message).not.toContain('private');
  });
  it('classifies network failures and interrupted bodies as unavailable', async () => {
    const offline = new OpenAiProvider(
      'key',
      'model',
      vi.fn().mockRejectedValue(new Error('private network detail')),
    );
    const stream = new ReadableStream({
      start: (controller) => controller.error(new Error('private upstream internals')),
    });
    for (const attempt of [() => offline.generate(request), () => respond(new Response(stream))])
      await expect(attempt()).rejects.toMatchObject({
        code: 'AI_UNAVAILABLE',
        automatic: true,
        message: expect.not.stringContaining('private'),
      });
  });
  it.each([
    ['empty', new Response(null)],
    ['malformed', new Response('not-json')],
    ['incomplete', Response.json({ status: 'incomplete' })],
    ['not JSON inside', completed({ type: 'output_text', text: 'bad-json' })],
    ['oversized', new Response('x'.repeat(150001))],
  ])('rejects an answer that is %s', async (_, response) => {
    await expect(respond(response)).rejects.toBeInstanceOf(InvalidAnswer);
  });
  it('preserves a refusal', async () => {
    await expect(respond(completed({ type: 'refusal' }))).rejects.toMatchObject({
      code: 'AI_REFUSED',
      automatic: false,
    });
  });
});
describe('resume analysis rules', () => {
  const check = (raw: unknown) => resumeAnalysis.check!(analysisSchema.parse(raw), input);
  it('accepts an answer bound to the evidence', () => {
    expect(check(empty)).toEqual(empty);
  });
  it.each(['missing', 'duplicate', 'stale'])('rejects %s block references', (kind) => {
    const s = {
      id: randomUUID(),
      factId: kind === 'missing' ? randomUUID() : factId,
      before: kind === 'stale' ? 'Changed' : 'React',
      after: 'React interfaces',
      reason: 'Clarity',
    };
    expect(() =>
      check({ requirements: [], suggestions: kind === 'duplicate' ? [s, s] : [s] }),
    ).toThrow('invalid or duplicate');
  });
  it('rejects unknown fields, invented quotes and invented evidence', () => {
    expect(analysisSchema.safeParse({ ...empty, extra: true }).success).toBe(false);
    const requirement = { id: randomUUID(), kind: 'mandatory' };
    expect(() =>
      check({
        ...empty,
        requirements: [{ ...requirement, state: 'unsupported', quote: 'Kubernetes', factIds: [] }],
      }),
    ).toThrow('must quote');
    expect(() =>
      check({
        ...empty,
        requirements: [
          { ...requirement, state: 'supported', quote: 'React', factIds: [randomUUID()] },
        ],
      }),
    ).toThrow('approved profile facts');
  });
});
describe('environment of a child process', () => {
  const secrets = {
    POSTGRES_PASSWORD: 'synthetic-database-value',
    POSTGRES_USER: 'synthetic-user-value',
    RUNTIME_DATABASE_PASSWORD: 'synthetic-runtime-value',
    REDIS_PASSWORD: 'synthetic-redis-value',
    SESSION_SECRET: 'synthetic-session-value',
    OWNER_PASSWORD: 'synthetic-owner-value',
    ANTHROPIC_API_KEY: 'synthetic-anthropic-value',
    ANTHROPIC_AUTH_TOKEN: 'synthetic-token-value',
    OPENAI_API_KEY: 'synthetic-openai-value',
    CODEX_API_KEY: 'synthetic-codex-value',
    openai_api_key: 'synthetic-lower-value',
    NODE_OPTIONS: '--synthetic-option-value',
    DATABASE_URL: 'synthetic-url-value',
  };
  it('contains no credentials or API keys, also as seen by the started process', () => {
    const environment = childEnvironment({ ...process.env, ...secrets });
    const seen = execFileSync(
      process.execPath,
      ['-e', 'process.stdout.write(JSON.stringify(process.env))'],
      { env: environment, encoding: 'utf8' },
    );
    for (const text of [JSON.stringify(environment), seen]) {
      expect(text).not.toContain('synthetic-');
      for (const name of Object.keys(secrets)) expect(text).not.toContain(name);
    }
  });
  it('keeps system, profile, locale and proxy variables whatever their case', () => {
    const kept = {
      Path: 'C:\\Windows',
      SystemRoot: 'C:\\Windows',
      USERPROFILE: 'C:\\Profile',
      TEMP: 'C:\\Temp',
      LANG: 'uk_UA.UTF-8',
      https_proxy: 'http://127.0.0.1:1',
    };
    expect(childEnvironment({ ...kept, UNKNOWN: 'x', EMPTY: undefined })).toEqual(kept);
  });
});
