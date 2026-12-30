import { scheduleBackup, backupStatus, runBackup } from '../apps/api/src/backups';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Database } from '../apps/api/src/database';
import { CrmService } from '../apps/api/src/crm.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { OperationsService } from '../apps/api/src/operations.service';
import { SettingsService } from '../apps/api/src/settings.service';
import { ResumeAnalysisService } from '../apps/api/src/resume-analysis.service';
import { OperationError } from '../apps/api/src/operation-error';
import { AiService } from '../apps/api/src/ai/ai.service';
import {
  analysisInputSchema,
  analysisSchema,
  resumeAnalysis,
} from '../apps/api/src/ai/tasks/resume-analysis';
import { profileSchema } from '../apps/api/src/resume.domain';
import { renderResume } from '../apps/api/src/resume.pdf';
import { storagePath } from '../apps/api/src/config';
const db = new Database(),
  resumes = new ResumeService(db, new CrmService(db)),
  ops = new OperationsService(db, resumes),
  analysis = new ResumeAnalysisService(db, resumes, new AiService(ops, new SettingsService(db)));
const owner = `operations-test-${randomUUID()}`,
  factId = randomUUID();
let draftId: string;
const profile = profileSchema.parse({
  name: 'Synthetic Candidate',
  headline: '',
  email: '',
  phone: '',
  location: '',
  website: '',
  facts: [
    {
      id: factId,
      kind: 'experience',
      title: 'Engineer',
      context: '',
      text: 'Built React interfaces.',
      approved: true,
    },
  ],
});
beforeAll(async () => {
  await db.$connect();
  const crm = new CrmService(db),
    company = await crm.saveCompany(owner, { name: 'Synthetic Operations Company' });
  const vacancy = await crm.saveVacancy(owner, {
    companyId: company.id,
    title: 'React Engineer',
    description: 'React required. Kubernetes preferred.',
  });
  await resumes.saveProfile(owner, { revision: 0, content: profile });
  draftId = (
    await resumes.create(owner, { vacancyId: vacancy.id, name: 'Synthetic operations resume' })
  ).id;
});
afterAll(async () => {
  const files = await db.resumeArtifact.findMany({ where: { ownerId: owner } });
  await db.setting.deleteMany({ where: { ownerId: owner, key: 'application.backups' } });
  await db.operationRun.deleteMany({ where: { ownerId: owner } });
  await db.resumeDraft.updateMany({ where: { ownerId: owner }, data: { parentVersionId: null } });
  await db.resumeVersion.deleteMany({ where: { ownerId: owner } });
  await db.resumeDraft.deleteMany({ where: { ownerId: owner } });
  await db.resumeArtifact.deleteMany({ where: { ownerId: owner } });
  await db.candidateProfile.deleteMany({ where: { ownerId: owner } });
  await db.vacancy.deleteMany({ where: { ownerId: owner } });
  await db.company.deleteMany({ where: { ownerId: owner } });
  for (const file of files) await unlink(join(storagePath, file.storageKey)).catch(() => {});
  await db.$disconnect();
});
describe('Durable PostgreSQL operation ledger', () => {
  it('rejects unknown statuses and attempt budgets outside the allowed range', async () => {
    const run = { ownerId: owner, kind: 'diagnostic', input: {} };
    for (const invalid of [{ status: 'unknown' }, { maxAttempts: 31 }, { attemptCount: -1 }])
      await expect(
        db.operationRun.create({ data: { ...run, ...invalid, requestKey: randomUUID() } }),
      ).rejects.toThrow();
    expect(await db.operationRun.count({ where: { ownerId: owner } })).toBe(0);
  });
  it('deduplicates publication requests, scopes owners and claims one attempt under concurrent delivery', async () => {
    const [a, b] = await Promise.all([
      ops.publish(owner, draftId, { revision: 0, approved: true }),
      ops.publish(owner, draftId, { revision: 0, approved: true }),
    ]);
    expect(a.id).toBe(b.id);
    await expect(ops.get('other-owner', a.id)).rejects.toThrow('not found');
    const claims = await Promise.all([
      ops.claim(a.id, 0, 'worker-a'),
      ops.claim(a.id, 0, 'worker-b'),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    const claim = claims.find(Boolean)!;
    const draft = await resumes.draft(owner, draftId),
      bytes = await renderResume(profile, draft.content as never);
    await resumes.publish(
      owner,
      draftId,
      { revision: 0, approved: true },
      { runId: a.id, attemptId: claim.attempt.id, buffer: bytes },
    );
    expect((await ops.get(owner, a.id)).status).toBe('succeeded');
    expect(await ops.claim(a.id, 0, 'duplicate')).toBeNull();
    expect(await db.resumeVersion.count({ where: { draftId } })).toBe(1);
  });
  it('preserves transient failures, backoff, manual retry and eventual success', async () => {
    const run = await ops.diagnostic(owner, { scenario: 'exhausted' });
    for (let number = 1; number <= 3; number++) {
      const current = await ops.get(owner, run.id),
        claim = await ops.claim(run.id, current.generation, 'test-worker');
      expect(claim).not.toBeNull();
      await ops.fail(
        run.id,
        claim!.attempt.id,
        new OperationError('TRANSIENT', 'Synthetic transient failure.', true),
      );
      await db.operationRun.update({ where: { id: run.id }, data: { nextAttemptAt: new Date(0) } });
    }
    const failed = await ops.get(owner, run.id);
    expect(failed.status).toBe('failed');
    expect(failed.attempts).toHaveLength(3);
    const retry = await ops.retry(owner, run.id),
      claim = await ops.claim(run.id, retry.generation, 'new-worker');
    await ops.finish(run.id, claim!.attempt.id, { ok: true });
    const recovered = await ops.get(owner, run.id);
    expect(recovered.status).toBe('succeeded');
    expect(recovered.attempts.map((a) => a.status)).toEqual([
      'failed',
      'failed',
      'failed',
      'succeeded',
    ]);
    expect(recovered.attempts.map((a) => a.trigger)).toEqual([
      'initial',
      'automatic_retry',
      'automatic_retry',
      'manual_retry',
    ]);
  });
  it('fences expired leases and late results, then recovers interrupted work', async () => {
    const run = await ops.diagnostic(owner, { scenario: 'slow' }),
      claim = await ops.claim(run.id, 0, 'dead-worker');
    await db.operationRun.update({ where: { id: run.id }, data: { leaseUntil: new Date(0) } });
    expect(await ops.finish(run.id, claim!.attempt.id, { late: true })).toBe(false);
    await ops.recover();
    const interrupted = await ops.get(owner, run.id);
    expect(interrupted.errorCode).toBe('WORKER_INTERRUPTED');
    expect(interrupted.status).toBe('retrying');
    expect(await ops.heartbeat(run.id, claim!.attempt.id)).toBe(false);
    expect(await ops.finish(run.id, claim!.attempt.id, { late: true })).toBe(false);
    await db.operationRun.update({ where: { id: run.id }, data: { nextAttemptAt: new Date(0) } });
    const recovered = await ops.claim(run.id, interrupted.generation, 'new-worker');
    await ops.finish(run.id, recovered!.attempt.id, { ok: true });
    expect((await ops.get(owner, run.id)).attempts[0].errorCode).toBe('WORKER_INTERRUPTED');
    expect((await ops.get(owner, run.id)).attempts[1].trigger).toBe('recovery');
  });
  it('does not automatically or manually retry permanent failures', async () => {
    const run = await ops.diagnostic(owner, { scenario: 'permanent' }),
      claim = await ops.claim(run.id, 0, 'worker');
    await ops.fail(
      run.id,
      claim!.attempt.id,
      new OperationError('INVALID_OUTPUT', 'Invalid provider output.'),
    );
    expect((await ops.get(owner, run.id)).status).toBe('failed');
    await expect(ops.retry(owner, run.id)).rejects.toThrow('eligible');
  });
  it('leaves a failure that costs a request to the owner instead of repeating it', async () => {
    const run = await ops.diagnostic(owner, { scenario: 'permanent' }),
      claim = await ops.claim(run.id, 0, 'worker');
    await ops.fail(run.id, claim!.attempt.id, new OperationError('LIMIT', 'Limit.', true, false));
    expect(await ops.get(owner, run.id)).toMatchObject({ status: 'failed', retryable: true });
    expect((await ops.retry(owner, run.id)).status).toBe('retrying');
  });
  it('cancels waiting and running work and ignores its late result', async () => {
    const waiting = await ops.diagnostic(owner, { scenario: 'slow' });
    await expect(ops.cancel('other-owner', waiting.id)).rejects.toThrow('not found');
    await ops.cancel(owner, waiting.id);
    expect(await ops.claim(waiting.id, 1, 'worker')).toBeNull();
    const running = await ops.diagnostic(owner, { scenario: 'slow' }),
      claim = await ops.claim(running.id, 0, 'worker');
    await ops.cancel(owner, running.id);
    expect(await ops.heartbeat(running.id, claim!.attempt.id)).toBe(false);
    expect(await ops.finish(running.id, claim!.attempt.id, { late: true })).toBe(false);
    expect(
      await ops.fail(running.id, claim!.attempt.id, new OperationError('LATE', 'Late.', true)),
    ).toBe(false);
    const cancelled = await ops.get(owner, running.id);
    expect(cancelled).toMatchObject({ status: 'cancelled', output: null, retryable: false });
    expect(cancelled.attempts[0].status).toBe('cancelled');
    await expect(ops.cancel(owner, running.id)).rejects.toThrow('already finished');
  });
  it('requires explicit decisions and protects changed draft/profile evidence', async () => {
    const draft = await resumes.draft(owner, draftId);
    const input = analysisInputSchema.parse({
      draftId,
      revision: draft.revision,
      profileRevision: 1,
      profile: draft.profileSnapshot,
      content: draft.content,
      vacancy: { description: 'React required. Kubernetes preferred.' },
    });
    const suggestionId = randomUUID(),
      requirementId = randomUUID();
    const output = resumeAnalysis.check!(
      analysisSchema.parse({
        requirements: [
          {
            id: requirementId,
            quote: 'React required.',
            kind: 'mandatory',
            state: 'supported',
            factIds: [factId],
          },
        ],
        suggestions: [
          {
            id: suggestionId,
            factId,
            before: 'Built React interfaces.',
            after: 'Developed interfaces using React.',
            reason: 'Clear wording.',
          },
        ],
      }),
      input,
    );
    const run = await ops.create(owner, 'resume.analyze', draftId, randomUUID(), input),
      claim = await ops.claim(run.id, 0, 'fixture-provider');
    await ops.finish(run.id, claim!.attempt.id, output);
    await expect(
      analysis.decide('other-owner', run.id, {
        revision: draft.revision,
        suggestionId,
        decision: 'accepted',
      }),
    ).rejects.toThrow('not found');
    await analysis.decide(owner, run.id, {
      revision: draft.revision,
      suggestionId,
      decision: 'accepted',
    });
    let changed = await resumes.draft(owner, draftId);
    expect((changed.content as { blocks: { text: string }[] }).blocks[0].text).toBe(
      'Developed interfaces using React.',
    );
    await expect(
      analysis.decide(owner, run.id, {
        revision: changed.revision,
        suggestionId,
        decision: 'accepted',
      }),
    ).rejects.toThrow('already');
    await analysis.adoptRequirements(owner, run.id, { revision: changed.revision, reviewed: true });
    changed = await resumes.draft(owner, draftId);
    expect(changed.requirements).toHaveLength(1);
    expect((await db.resumeVersion.findFirst({ where: { draftId } }))!.content).toEqual(
      input.content,
    );
    const stale = await ops.create(owner, 'resume.analyze', draftId, randomUUID(), {
        ...input,
        revision: changed.revision,
      }),
      staleClaim = await ops.claim(stale.id, 0, 'fixture');
    const newSuggestion = {
      ...output,
      suggestions: [
        { ...output.suggestions[0], id: randomUUID(), before: 'Developed interfaces using React.' },
      ],
    };
    await ops.finish(stale.id, staleClaim!.attempt.id, newSuggestion);
    await resumes.saveProfile(owner, { revision: 1, content: profile });
    await expect(
      analysis.decide(owner, stale.id, {
        revision: changed.revision,
        suggestionId: newSuggestion.suggestions[0].id,
        decision: 'accepted',
      }),
    ).rejects.toThrow('Profile changed');
  });
});

it('keeps backup preferences owner-scoped and schedules once per enabled version and UTC day', async () => {
  const preferences = new SettingsService(db);
  const key = 'application.backups';
  const state = (now?: Date) => backupStatus(owner, preferences, ops, now);
  const enqueue = (now?: Date) => scheduleBackup(owner, preferences, ops, now);
  await enqueue();
  expect(await state()).toMatchObject({ enabled: false, warning: null, last: null });
  expect(await ops.latest(owner, 'backup.daily', null)).toBeNull();
  const value = { enabled: true, folder: 'D:\\Synthetic', keep: 3 };
  for (const bad of [
    { keep: 0 },
    { keep: 366 },
    { folder: '../elsewhere' },
    { folder: '\\\\server\\share' },
    { folder: 'D:\\..\\bad' },
  ])
    await expect(
      preferences.update(owner, key, { version: 0, value: { ...value, ...bad } }),
    ).rejects.toThrow();
  await preferences.update(owner, key, { version: 0, value });
  expect((await state()).warning).toContain('No verified backup');
  await Promise.all([enqueue(), enqueue()]);
  const [first] = await db.operationRun.findMany({
    where: { ownerId: owner, kind: 'backup.daily' },
  });
  expect(await db.operationRun.count({ where: { ownerId: owner, kind: 'backup.daily' } })).toBe(1);
  expect(first.input).toEqual({ version: 1 });
  expect(await state()).toMatchObject({ active: true, warning: null });
  expect((await state(new Date(Date.now() + 21 * 60000))).warning).toContain('delayed');
  await expect(runBackup(first, preferences, new AbortController().signal)).rejects.toMatchObject({
    code: 'BACKUP_INACTIVE',
  });
  const claim = await ops.claim(first.id, first.generation, 'synthetic-worker');
  await ops.finish(first.id, claim!.attempt.id, { verified: true });
  const saved = await state();
  expect(saved.last).toBeInstanceOf(Date);
  await enqueue();
  expect((await ops.latest(owner, 'backup.daily', null))?.id).toBe(first.id);
  const later = new Date(Date.now() + 37 * 3600000);
  expect((await state(later)).warning).toContain('36 hours');
  await enqueue(later);
  const pending = await ops.latest(owner, 'backup.daily', null);
  expect(pending?.id).not.toBe(first.id);
  const second = await ops.claim(pending!.id, pending!.generation, 'synthetic-worker');
  await ops.fail(
    pending!.id,
    second!.attempt.id,
    new OperationError('BACKUP_FULL', 'Synthetic failure'),
  );
  expect(await state()).toMatchObject({
    last: saved.last,
    warning: expect.stringContaining('disk is full'),
  });
  expect(await backupStatus(owner + '-other', preferences, ops)).toMatchObject({
    last: null,
    warning: null,
  });
  await preferences.update(owner, key, { version: 1, value: { ...value, enabled: false } });
  await enqueue(later);
  expect((await state()).warning).toBeNull();
  expect((await ops.latest(owner, 'backup.daily', null))?.id).toBe(pending?.id);
});
