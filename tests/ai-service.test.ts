import { assertLetterCurrent, proposeLetter, saveLetter } from '../apps/api/src/cover-letter';
import { beforeAll, beforeEach, afterAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AiService, limitPause, type RetryChoice } from '../apps/api/src/ai/ai.service';
import { AiError, type AiFailureCode } from '../apps/api/src/ai/errors';
import {
  checkConnection,
  providers,
  refreshProviders,
  workerAi,
} from '../apps/api/src/ai/providers';
import { routeFor } from '../apps/api/src/ai/routing';
import { runAiTask } from '../apps/api/src/ai/runner';
import { resumeTailor } from '../apps/api/src/ai/tasks/resume-tailor';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import type { Prisma } from '../apps/api/src/generated/prisma/client';
import { OperationsService } from '../apps/api/src/operations.service';
import { ResumeProposalService } from '../apps/api/src/resume-proposal.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { settingKey, SettingsService } from '../apps/api/src/settings.service';
import { addApplication } from './synthetic';

const db = new Database(),
  crm = new CrmService(db),
  resumes = new ResumeService(db, crm),
  operations = new OperationsService(db, resumes),
  settings = new SettingsService(db),
  ai = new AiService(operations, settings),
  proposals = new ResumeProposalService(db, resumes, ai);
const owner = `ai-test-${randomUUID()}`,
  workerId = randomUUID();
let draftId: string;

async function route(value: unknown) {
  const { version } = await settings.get(owner, 'ai.routing');
  await settings.update(owner, 'ai.routing', { version, value });
}
const tailor = () => proposals.tailor(owner, draftId, { revision: 0, consent: true });
/** What the worker does with one attempt. */
async function work(id: string) {
  const run = await operations.get(owner, id);
  const claim = await operations.claim(id, run.generation, workerId);
  const { value } = await settings.get(owner, 'ai.routing');
  try {
    const { output, details } = await runAiTask(resumeTailor, run.input, {
      route: routeFor(value, 'resume.tailor', 'none'),
      fallbackRule: value.fallbackRule,
      chosenFallback: (run.details as RetryChoice).fallback,
      contacts: {},
      providers,
      signal: new AbortController().signal,
    });
    await operations.finish(
      id,
      claim!.attempt.id,
      output,
      details as unknown as Prisma.InputJsonValue,
    );
  } catch (error) {
    await operations.fail(id, claim!.attempt.id, error as AiError);
  }
  return ai.get(owner, id);
}
beforeAll(async () => {
  // The longest accepted vacancy, in a two-byte alphabet.
  const description = `Потрібен React.\n${'Опис вакансії. '.repeat(5000)}`.slice(0, 59990);
  const { vacancy } = await addApplication(db, owner, {
    company: 'Synthetic AI Company',
    title: 'React Engineer',
    description: description.padEnd(60000, '.'),
  });
  expect(vacancy.description).toHaveLength(60000);
  await resumes.saveProfile(owner, {
    revision: 0,
    content: {
      name: 'Synthetic Candidate',
      headline: '',
      email: 'synthetic@example.com',
      phone: '',
      location: '',
      website: '',
      facts: [{ id: randomUUID(), kind: 'skill', title: 'Skills', text: 'React.', approved: true }],
    },
  });
  draftId = (await resumes.create(owner, { vacancyId: vacancy.id, name: 'Synthetic draft' })).id;
});
beforeEach(async () => {
  await db.operationRun.deleteMany({ where: { ownerId: owner } });
  await db.workerHeartbeat.upsert({
    where: { id: workerId },
    create: {
      id: workerId,
      aiStatus: 'configured',
      ai: workerAi() as unknown as Prisma.InputJsonValue,
    },
    update: { heartbeatAt: new Date() },
  });
  await route({ all: { provider: 'fake' } });
});
afterAll(async () => {
  await db.workerHeartbeat.deleteMany({ where: { id: workerId } });
  await db.setting.deleteMany({ where: { ownerId: { startsWith: owner } } });
  await db.operationRun.deleteMany({ where: { ownerId: owner } });
  await db.resumeDraft.deleteMany({ where: { ownerId: owner } });
  await db.candidateProfile.deleteMany({ where: { ownerId: owner } });
  await db.application.deleteMany({ where: { ownerId: owner } });
  await db.vacancy.deleteMany({ where: { ownerId: owner } });
  await db.company.deleteMany({ where: { ownerId: owner } });
  await db.$disconnect();
});

describe('owner settings', () => {
  const other = `${owner}-settings`;
  it('returns defaults, saves validated values and belongs to one owner', async () => {
    const defaults = { fallbackRule: 'ask', all: null, tasks: {} };
    expect(await settings.get(other, 'ai.routing')).toEqual({
      value: defaults,
      version: 0,
      valid: true,
    });
    const saved = await settings.update(other, 'ai.routing', {
      version: 0,
      value: { all: { provider: 'none' } },
    });
    expect(saved).toEqual({
      version: 1,
      valid: true,
      value: { ...defaults, all: { provider: 'none', model: '', fallback: null } },
    });
    expect(await settings.get(other, 'ai.routing')).toEqual(saved);
    expect((await settings.get(`${other}-2`, 'ai.routing')).version).toBe(0);
    await expect(
      settings.update(other, 'ai.routing', { version: 1, value: { fallbackRule: 'never' } }),
    ).rejects.toThrow('highlighted');
    expect(await settings.get(other, 'ai.routing')).toEqual(saved);
    expect((await crm.exportData(other)).settings).toHaveLength(1);
  });
  it('lets only one of two simultaneous changes win', async () => {
    const name = `${other}-race`;
    for (const version of [0, 1]) {
      const results = await Promise.allSettled(
        ['ask', 'automatic'].map((fallbackRule) =>
          settings.update(name, 'ai.routing', { version, value: { fallbackRule } }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect((await settings.get(name, 'ai.routing')).version).toBe(version + 1);
    }
  });
  it('says that a value no longer fits, keeps its valid parts and rejects unknown keys', async () => {
    const name = `${other}-old`;
    const value = { all: { provider: 'none' }, tasks: { 'old.task': { provider: 'openai-api' } } };
    await db.setting.create({ data: { ownerId: name, key: 'ai.routing', value } });
    expect(await settings.get(name, 'ai.routing')).toMatchObject({
      version: 1,
      valid: false,
      value: { all: { provider: 'none' }, tasks: {} },
    });
    await settings.update(name, 'ai.routing', { version: 1, value: {} });
    expect((await settings.get(name, 'ai.routing')).valid).toBe(true);
    expect(() => settingKey('unknown')).toThrow('not found');
    expect(() => settingKey('constructor')).toThrow('not found');
  });
});
describe('AI settings screen', () => {
  it('shows states and the last check of the owner, and never a key', async () => {
    const { id } = await ai.check(owner, { provider: 'codex-cli' });
    const claim = await operations.claim(id, 0, workerId);
    await operations.fail(id, claim!.attempt.id, new AiError('AI_NOT_CONFIGURED'));
    const view = await ai.overview(owner);
    const codex = view.providers.find((item) => item.id === 'codex-cli')!;
    expect(view).toMatchObject({ worker: true, defaultProvider: { id: 'none' } });
    expect(view.tasks).toContain('english.review');
    expect(view.providers.map((item) => item.id)).toEqual([
      'claude-cli',
      'codex-cli',
      'openai-api',
      'fake',
    ]);
    expect(codex.check).toMatchObject({
      id,
      status: 'failed',
      message: expect.stringContaining('did not accept the sign-in'),
    });
    const stranger = await ai.overview(randomUUID());
    expect(stranger.providers.every((item) => item.check === null)).toBe(true);
    await expect(ai.check(owner, { provider: 'none' })).rejects.toThrow();
  });
  it('checks a connection and finds no program of the computer in a test run', async () => {
    const { signal } = new AbortController();
    await refreshProviders(true);
    expect(workerAi().providers).toMatchObject({
      'claude-cli': 'not_installed',
      'codex-cli': 'not_installed',
    });
    await expect(checkConnection('fake', '', signal)).resolves.toBeUndefined();
    await expect(checkConnection('claude-cli', '', signal)).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
    });
    await expect(checkConnection('fake', 'limit', signal)).rejects.toMatchObject({
      code: 'AI_LIMIT',
    });
  });
});
describe('AI runs', () => {
  it('reads a vacancy of 60,000 characters and says what was left out', async () => {
    const started = await tailor();
    expect(started).toMatchObject({ task: 'resume.tailor', status: 'queued', result: null });
    expect(JSON.stringify(started)).not.toContain('synthetic@example.com');
    const done = await work(started.id);
    expect(done).toMatchObject({
      status: 'succeeded',
      provider: { id: 'fake', name: 'Test provider' },
      message: null,
    });
    expect(done.shortened!.originalChars).toBe(60000);
    expect(done.shortened!.sentChars).toBeLessThanOrEqual(30000);
    expect((done.result as { requirements: { quote: string }[] }).requirements[0].quote).toBe(
      'Потрібен React.',
    );
    expect((await resumes.draft(owner, draftId)).revision).toBe(0);
  });
  it('shares a run until it fails or is cancelled, then starts a new one', async () => {
    const first = await tailor();
    expect((await tailor()).id).toBe(first.id);
    expect((await ai.cancel(owner, first.id)).status).toBe('cancelled');
    const second = await tailor();
    expect(second.id).not.toBe(first.id);
    await work(second.id);
    expect((await tailor()).id).toBe(second.id);
    expect(await db.operationRun.count({ where: { ownerId: owner } })).toBe(2);
  });
  it('finds the latest run of a task and target for its owner only', async () => {
    const query = { task: 'resume.tailor', targetId: draftId };
    expect(await ai.latest(owner, query)).toEqual({ run: null });
    const first = await tailor();
    await ai.cancel(owner, first.id);
    const second = await tailor();
    expect((await ai.latest(owner, query)).run?.id).toBe(second.id);
    expect(await ai.latest('other-owner', query)).toEqual({ run: null });
    expect(await ai.latest(owner, { ...query, targetId: randomUUID() })).toEqual({ run: null });
    expect(await ai.latest(owner, { task: 'resume.tailor' })).toEqual({ run: null });
    await expect(ai.latest(owner, { task: 'diagnostic' })).rejects.toThrow('highlighted');
  });
  it('keeps runs and other operations of different owners apart', async () => {
    const { id } = await tailor();
    for (const call of [
      () => ai.get('other-owner', id),
      () => ai.cancel('other-owner', id),
      () => ai.retry('other-owner', id, { fallback: null }),
    ])
      await expect(call()).rejects.toThrow('not found');
    const other = await operations.diagnostic(owner, { scenario: 'healthy' });
    await expect(ai.get(owner, other.id)).rejects.toThrow('not found');
    await expect(ai.cancel(owner, other.id)).rejects.toThrow('not found');
  });
  it('stores only a safe failure and offers the fallback when the rule is to ask', async () => {
    const primary = { provider: 'openai-api', model: 'synthetic-model' };
    await route({ all: { ...primary, fallback: { provider: 'fake' } } });
    const { id } = await tailor();
    const failed = await work(id);
    const code: AiFailureCode = 'AI_NOT_CONFIGURED';
    expect(failed).toMatchObject({ status: 'failed', errorCode: code, canRetry: true });
    expect(failed.message).toBe(new AiError(code).message);
    expect(failed.fallback).toEqual({ id: 'fake', name: 'Test provider' });
    expect((await ai.retry(owner, id, { fallback: 'fake' })).status).toBe('retrying');
    expect(await work(id)).toMatchObject({ status: 'succeeded', provider: { id: 'fake' } });
  });
  it('refuses a retry with a provider that is not the offered fallback', async () => {
    const primary = { provider: 'openai-api', model: 'synthetic-model' };
    await route({ all: { ...primary, fallback: { provider: 'fake' } } });
    const { id } = await tailor();
    expect((await work(id)).fallback?.id).toBe('fake');
    await expect(ai.retry(owner, id, { fallback: 'openai-api' })).rejects.toMatchObject({
      status: 409,
    });
    await route({ all: primary });
    await expect(ai.retry(owner, id, { fallback: 'fake' })).rejects.toMatchObject({ status: 409 });
    expect(await ai.get(owner, id)).toMatchObject({ status: 'failed', fallback: null });
  });
  it('sends nothing when the fallback changes after the click', async () => {
    const primary = { provider: 'openai-api', model: 'synthetic-model' };
    await route({ all: { ...primary, fallback: { provider: 'fake' } } });
    const { id } = await tailor();
    await work(id);
    await ai.retry(owner, id, { fallback: 'fake' });
    await route({ all: primary });
    expect(await work(id)).toMatchObject({ errorCode: 'AI_FALLBACK_CHANGED', canRetry: true });
    // A plain retry, also from System activity, forgets the earlier choice.
    await operations.retry(owner, id);
    expect((await operations.get(owner, id)).details).toEqual({});
    expect(await work(id)).toMatchObject({ errorCode: 'AI_NOT_CONFIGURED' });
  });
  it('keeps the same key of different tasks apart', async () => {
    const other = await operations.create(owner, 'other.task', null, `${draftId}:0`, {});
    const own = await tailor();
    expect(own.id).not.toBe(other.id);
    expect((await operations.get(owner, own.id)).requestKey).toBe(`resume.tailor:${draftId}:0`);
  });
  it('does not offer a fallback that cannot help', async () => {
    await route({
      all: { provider: 'fake', model: 'limit', fallback: { provider: 'openai-api' } },
    });
    expect(await work((await tailor()).id)).toMatchObject({
      errorCode: 'AI_LIMIT',
      canRetry: true,
      fallback: null,
    });
  });
  it('waits for the limit only after a click, and again while it is used up', async () => {
    await route({ all: { provider: 'fake', model: 'limit' } });
    const { id } = await tailor();
    expect(await work(id)).toMatchObject({ errorCode: 'AI_LIMIT', waitsUntil: null });
    await expect(ai.retry(owner, id, { fallback: 'fake', later: true })).rejects.toThrow('limit');
    const waiting = await ai.retry(owner, id, { fallback: null, later: true });
    expect(waiting.status).toBe('retrying');
    expect(waiting.waitsUntil!.getTime()).toBeGreaterThan(Date.now() + limitPause - 60000);
    expect(await operations.claim(id, 2, workerId)).toBeNull();
    // An hour later the limit is still used up.
    await db.operationRun.update({ where: { id }, data: { nextAttemptAt: new Date() } });
    const claim = await operations.claim(id, (await operations.get(owner, id)).generation, 'w');
    const again = new Date(Date.now() + limitPause);
    await operations.fail(id, claim!.attempt.id, new AiError('AI_LIMIT'), false, again);
    expect(await ai.get(owner, id)).toMatchObject({ status: 'retrying', waitsUntil: again });
    await ai.cancel(owner, id);
    expect(await ai.get(owner, id)).toMatchObject({ status: 'cancelled', waitsUntil: null });
  });
  it('adds up what finished work of the owner took', async () => {
    await work((await tailor()).id);
    expect(await ai.usage(owner)).toEqual({
      days: 7,
      tasks: [{ task: 'resume.tailor', runs: 1, inputTokens: 1000, outputTokens: 100 }],
    });
    expect((await ai.usage('other-owner')).tasks).toEqual([]);
  });
  it.each([
    [{ all: { provider: 'none' } }, 'off', 'AI is off'],
    [{}, 'off', 'AI is off'],
    [{ all: { provider: 'openai-api' } }, 'not_configured', 'not set up'],
  ])('refuses to start with the route %j', async (value, state, message) => {
    await route(value);
    expect((await ai.tasks(owner))['resume.tailor'].state).toBe(state);
    await expect(tailor()).rejects.toThrow(message);
    expect(await db.operationRun.count({ where: { ownerId: owner } })).toBe(0);
  });
  it('refuses to start without a running worker', async () => {
    await db.workerHeartbeat.updateMany({ data: { heartbeatAt: new Date(0) } });
    expect((await ai.tasks(owner))['resume.tailor']).toEqual({
      state: 'worker_unavailable',
      provider: null,
    });
    await expect(tailor()).rejects.toThrow('Background work is stopped');
  });
  it('rejects input that does not fit the task', async () => {
    await expect(ai.start(owner, 'resume.tailor', { draftId })).rejects.toThrow('highlighted');
  });
});

it('limits tailoring to the selected draft and approved evidence, independently of other AI tasks', async () => {
  const start = () => proposals.tailor(owner, draftId, { revision: 0, consent: true });
  await expect(proposals.tailor(owner, draftId, { revision: 0, consent: false })).rejects.toThrow();
  await expect(
    proposals.tailor(owner + '-other', draftId, { revision: 0, consent: true }),
  ).rejects.toThrow();
  await expect(proposals.tailor(owner, draftId, { revision: 42, consent: true })).rejects.toThrow();
  const run = await start();
  expect((await start()).id).toBe(run.id);
  const stored = await operations.get(owner, run.id);
  expect(stored.kind).toBe('resume.tailor');
  expect(stored.input).toMatchObject({
    draftId,
    facts: [{ text: 'React.' }],
    vacancy: { title: 'React Engineer' },
  });
  expect(JSON.stringify(stored.input)).not.toMatch(
    /Synthetic Candidate|synthetic@example|Synthetic AI Company|applicationId/,
  );
  await db.operationRun.update({ where: { id: run.id }, data: { status: 'succeeded' } });
  const decision = { revision: 0, keys: ['headline'], decision: 'accepted' };
  await expect(proposals.choose(owner + '-other', run.id, decision)).rejects.toThrow('not found');
  await expect(proposals.choose(owner, run.id, { ...decision, revision: 5 })).rejects.toThrow(
    'Profile or draft',
  );
  await expect(
    proposals.choose(owner, run.id, { ...decision, keys: [randomUUID()] }),
  ).rejects.toThrow('evidence');
  await proposals.choose(owner, run.id, decision);
  expect((await ai.get(owner, run.id)).decisions).toMatchObject({
    headline: { decision: 'accepted' },
  });
  expect((await resumes.draft(owner, draftId)).revision).toBe(0);
});

it('scopes and checks the application letter independently of later profile edits', async () => {
  const a = await addApplication(db, owner, { company: 'Letter Company', title: 'React Engineer' });
  const proposal = { revision: 0, language: 'en', consent: true };
  const letter = { text: 'My experience includes React.', language: 'en' };
  const profile = await resumes.profile(owner);
  try {
    await expect(
      proposeLetter(db, ai, owner, a.id, { ...proposal, consent: false }),
    ).rejects.toThrow();
    await expect(proposeLetter(db, ai, 'unrelated', a.id, proposal)).rejects.toThrow('not found');
    const run = await proposeLetter(db, ai, owner, a.id, proposal);
    const stored = await operations.get(owner, run.id);
    expect(JSON.stringify(stored.input)).not.toMatch(
      /synthetic@example|Synthetic Candidate|coverLetter/,
    );
    await assertLetterCurrent(db, owner, stored.input, profile!.revision);
    await expect(assertLetterCurrent(db, owner, stored.input, 99)).rejects.toThrow('changed');
    const rejected = await saveLetter(db, owner, a.id, {
      revision: 0,
      letter: { ...letter, text: 'Kubernetes developer' },
    });
    expect(rejected).toMatchObject({
      saved: false,
      issues: [{ kind: 'technology', value: 'Kubernetes' }],
    });
    expect((await crm.application(owner, a.id)).coverLetter).toBeNull();
    await expect(saveLetter(db, 'other', a.id, { revision: 0, letter })).rejects.toThrow(
      'not found',
    );
    await saveLetter(db, owner, a.id, { revision: 0, letter });
    await expect(saveLetter(db, owner, a.id, { revision: 0, letter: null })).rejects.toThrow(
      'changed',
    );
    await expect(proposeLetter(db, ai, owner, a.id, proposal)).rejects.toThrow('changed');
    await expect(assertLetterCurrent(db, owner, stored.input, profile!.revision)).rejects.toThrow(
      'changed',
    );
    const changed = await resumes.saveProfile(owner, {
      revision: profile!.revision,
      content: { ...profile!.content, facts: [] },
    });
    await expect(proposeLetter(db, ai, owner, a.id, { ...proposal, revision: 1 })).rejects.toThrow(
      'Confirm at least',
    );
    const saved = await crm.application(owner, a.id);
    expect(saved.coverLetter).toBe(letter.text);
    expect(JSON.stringify(saved.events)).not.toContain(letter.text);
    expect((await crm.exportData(owner)).applications.find((x) => x.id === a.id)?.coverLetter).toBe(
      letter.text,
    );
    await saveLetter(db, owner, a.id, { revision: 1, letter: null });
    expect((await crm.application(owner, a.id)).coverLetter).toBeNull();
    await resumes.saveProfile(owner, { revision: changed.revision, content: profile!.content });
  } finally {
    await db.application.deleteMany({ where: { id: a.id, ownerId: owner } });
  }
});
