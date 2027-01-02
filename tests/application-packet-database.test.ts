import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { AiService } from '../apps/api/src/ai/ai.service';
import { workerAi } from '../apps/api/src/ai/providers';
import { ApplicationPacketService } from '../apps/api/src/application-packet.service';
import { storagePath } from '../apps/api/src/config';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import type { Prisma } from '../apps/api/src/generated/prisma/client';
import { OperationsService } from '../apps/api/src/operations.service';
import { profileSchema } from '../apps/api/src/resume.domain';
import { renderResume } from '../apps/api/src/resume.pdf';
import { ResumeProposalService } from '../apps/api/src/resume-proposal.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';
import { addApplication } from './synthetic';

const db = new Database(),
  crm = new CrmService(db),
  resumes = new ResumeService(db, crm),
  operations = new OperationsService(db, resumes),
  settings = new SettingsService(db),
  ai = new AiService(operations, settings),
  proposals = new ResumeProposalService(db, resumes, ai),
  packets = new ApplicationPacketService(db, ai, resumes, proposals, operations);
const owner = `packet-test-${randomUUID()}`,
  workerId = randomUUID(),
  factId = randomUUID();
const profile = profileSchema.parse({
  name: 'Alex Morgan',
  headline: 'Engineer',
  email: '',
  phone: '',
  location: '',
  website: '',
  facts: [
    { id: factId, kind: 'skill', title: 'Skills', text: 'React interfaces.', approved: true },
  ],
});
let id: string;
const prepare = (consent: boolean, revision = 0) =>
  packets.prepare(owner, id, { revision, language: 'en', consent });
async function route(value: unknown) {
  const { version } = await settings.get(owner, 'ai.routing');
  await settings.update(owner, 'ai.routing', { version, value });
}
/** What the worker does with the PDF. */
async function publish(runId: string) {
  const { generation, input } = await operations.get(owner, runId);
  const { draftId, revision, applicationId } = input as {
    draftId: string;
    revision: number;
    applicationId?: string;
  };
  const claim = await operations.claim(runId, generation, workerId);
  const draft = await resumes.draft(owner, draftId);
  const buffer = await renderResume(draft.profileSnapshot, draft.content as never);
  await resumes.publish(
    owner,
    draftId,
    { revision, approved: true },
    { runId, attemptId: claim!.attempt.id, buffer, applicationId },
  );
}
beforeAll(async () => {
  await db.$connect();
  await resumes.saveProfile(owner, { revision: 0, content: profile });
  await db.workerHeartbeat.create({
    data: {
      id: workerId,
      aiStatus: 'configured',
      ai: workerAi() as unknown as Prisma.InputJsonValue,
    },
  });
});
beforeEach(async () => {
  await db.workerHeartbeat.update({ where: { id: workerId }, data: { heartbeatAt: new Date() } });
  await route({ all: { provider: 'fake' } });
  const fields = { company: 'Packet Company', title: 'React Engineer' };
  id = (await addApplication(db, owner, { ...fields, description: 'React required.' })).id;
});
afterAll(async () => {
  const where = { ownerId: owner };
  const files = await db.resumeArtifact.findMany({ where });
  await db.application.deleteMany({ where });
  await db.operationRun.deleteMany({ where });
  await db.resumeDraft.updateMany({ where, data: { parentVersionId: null } });
  await db.resumeVersion.deleteMany({ where });
  await db.resumeDraft.deleteMany({ where });
  await db.resumeArtifact.deleteMany({ where });
  for (const table of [db.vacancy, db.company, db.candidateProfile, db.setting] as const)
    await (table as typeof db.vacancy).deleteMany({ where });
  await db.workerHeartbeat.deleteMany({ where: { id: workerId } });
  await db.$disconnect();
  for (const { storageKey } of files) await unlink(join(storagePath, storageKey)).catch(() => {});
});

describe('preparing an application', () => {
  it('asks AI for the resume and the letter at once, and a second click shares them', async () => {
    const { draftId } = await prepare(true);
    expect(await prepare(true)).toEqual({ draftId });
    const runs = await db.operationRun.findMany({ where: { ownerId: owner } });
    const mine = runs.filter((run) => [draftId, id].includes(run.targetId!));
    expect(mine.map((run) => run.kind).sort()).toEqual(['letter.draft', 'resume.tailor']);
    expect(await crm.application(owner, id)).toMatchObject({ coverLetter: null, resume: null });
  });
  it('makes only a draft by hand and leaves none behind when AI is off', async () => {
    await route({ all: { provider: 'none' } });
    const drafts = () => db.resumeDraft.count({ where: { ownerId: owner } });
    const before = await drafts();
    await expect(prepare(true)).rejects.toThrow('AI is off');
    expect(await drafts()).toBe(before);
    const { draftId } = await prepare(false);
    expect(await prepare(false)).toEqual({ draftId });
    expect(await drafts()).toBe(before + 1);
  });
  it('starts a new draft when the text of the vacancy changed', async () => {
    const { draftId } = await prepare(false);
    const { vacancyId } = await crm.application(owner, id);
    await db.vacancy.update({ where: { id: vacancyId }, data: { description: 'Vue required.' } });
    expect((await prepare(false)).draftId).not.toBe(draftId);
  });
  it('belongs to one owner and stops after the application was sent', async () => {
    const body = { revision: 0, language: 'en', consent: false };
    await expect(packets.prepare('other-owner', id, body)).rejects.toThrow('not found');
    await expect(packets.prepare(owner, id, { ...body, revision: 3 })).rejects.toThrow('changed');
    await crm.transition(owner, id, {
      status: 'applied',
      revision: 0,
      submittedAt: new Date().toISOString(),
      noResume: true,
    });
    await expect(prepare(false, 1)).rejects.toThrow('already sent');
  });
});
describe('approving an application', () => {
  const approve = async (draftId: string, body: object = {}) =>
    packets.approve(owner, id, {
      revision: 0,
      draft: { id: draftId, revision: 0 },
      letter: null,
      approved: true,
      ...body,
    });
  it('saves the changes and the letter, and the PDF attaches itself', async () => {
    const { draftId } = await prepare(false);
    const draft = await resumes.draft(owner, draftId);
    const content = structuredClone(draft.content) as { blocks: { text: string }[] };
    content.blocks[0].text = 'Accessible React interfaces.';
    const letter = { text: 'I build React interfaces.', language: 'en' };
    const reply = await approve(draftId, {
      draft: { id: draftId, revision: 0, content, requirements: [] },
      letter,
    });
    if (!reply.saved) throw new Error('The packet was refused');
    expect(await crm.application(owner, id)).toMatchObject({
      coverLetter: letter.text,
      resume: null,
    });
    await publish(reply.runId);
    const { resume, events, status } = await crm.application(owner, id);
    expect(status).toBe('draft');
    expect(resume?.version?.number).toBe(1);
    expect(events.map((event) => event.type)).toContain('resume_attached');
    expect((await resumes.draft(owner, draftId)).content).toEqual(content);
  });
  it('saves nothing while a fact is not confirmed, and lets the owner vouch for the letter', async () => {
    const { draftId } = await prepare(false);
    const draft = await resumes.draft(owner, draftId);
    const content = structuredClone(draft.content) as { blocks: { text: string }[] };
    content.blocks[0].text = 'Kubernetes and React.';
    const letter = { text: 'I know Docker.', language: 'en' };
    const changed = { id: draftId, revision: 0, content };
    expect(await approve(draftId, { draft: changed, letter })).toMatchObject({
      saved: false,
      issues: { resume: [{ value: 'Kubernetes' }], letter: [{ value: 'Docker' }] },
    });
    expect((await resumes.draft(owner, draftId)).revision).toBe(0);
    expect((await crm.application(owner, id)).coverLetter).toBeNull();
    // A letter can be vouched for, an invented fact of a resume cannot.
    const vouched = { letter, confirmed: true };
    expect(await approve(draftId, { ...vouched, draft: changed })).toMatchObject({ saved: false });
    expect(await approve(draftId, vouched)).toMatchObject({ saved: true });
  });
  it('does not replace the document of an application that was sent meanwhile', async () => {
    const { draftId } = await prepare(false);
    const reply = await approve(draftId);
    if (!reply.saved) throw new Error('The packet was refused');
    await crm.transition(owner, id, {
      status: 'applied',
      revision: 0,
      submittedAt: new Date().toISOString(),
      noResume: true,
    });
    await publish(reply.runId);
    expect((await operations.get(owner, reply.runId)).status).toBe('succeeded');
    expect((await crm.application(owner, id)).resume).toBeNull();
  });
  it('refuses a draft of another vacancy', async () => {
    const { draftId } = await prepare(false);
    const fields = { company: 'Other Company', title: 'Other role' };
    id = (await addApplication(db, owner, fields)).id;
    await expect(approve(draftId)).rejects.toThrow('not found');
  });
});
