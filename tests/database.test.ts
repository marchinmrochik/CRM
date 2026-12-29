import { quickInput, saveQuickEntry } from '../apps/api/src/quick-entry';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Database } from '../apps/api/src/database';
import { CrmService } from '../apps/api/src/crm.service';
const db = new Database();
const crm = new CrmService(db);
const owner = `integration-${randomUUID()}`;
let companyId: string;
let vacancyId: string;
let applicationId: string;
beforeAll(async () => {
  await db.$connect();
  const company = await crm.saveCompany(owner, { name: 'Synthetic Integration Company' });
  companyId = company.id;
  const vacancy = await crm.saveVacancy(owner, {
    companyId,
    title: 'Senior React',
    description: 'Original description',
  });
  vacancyId = vacancy.id;
  const application = await crm.createApplication(owner, { vacancyId });
  applicationId = application.id;
});
afterAll(async () => {
  // Remove only fixtures with this run's unique owner identifier.
  await db.$transaction(async (tx) => {
    const applications = { application: { ownerId: owner } };
    await tx.applicationEvent.deleteMany({ where: applications });
    await tx.note.deleteMany({ where: applications });
    await tx.nextAction.deleteMany({ where: applications });
    await tx.interview.deleteMany({ where: applications });
    await tx.application.deleteMany({ where: { ownerId: owner } });
    await tx.vacancy.deleteMany({ where: { ownerId: owner } });
    await tx.company.deleteMany({ where: { ownerId: owner } });
  });
  await db.$disconnect();
});
describe('PostgreSQL integrity', () => {
  it('rejects cross-owner access and invalid foreign ownership', async () => {
    await expect(crm.application('another-owner', applicationId)).rejects.toThrow(
      'Application not found',
    );
    await expect(
      crm.saveVacancy('another-owner', { companyId, title: 'Role', description: 'Description' }),
    ).rejects.toThrow('Company not found');
  });
  it('preserves captured evidence when vacancy content changes', async () => {
    await crm.saveVacancy(
      owner,
      { companyId, title: 'Changed role', description: 'Edited description' },
      vacancyId,
    );
    const row = await crm.application(owner, applicationId);
    expect(row.vacancySnapshot).toMatchObject({
      title: 'Senior React',
      description: 'Original description',
    });
    expect(row.vacancy.description).toBe('Edited description');
  });
  it('rejects duplicate drafts unless explicitly confirmed', async () => {
    await expect(crm.createApplication(owner, { vacancyId })).rejects.toThrow('already exists');
  });
  it('atomically writes status and event; stale revisions cannot add events', async () => {
    await crm.transition(owner, applicationId, {
      status: 'applied',
      revision: 0,
      submittedAt: new Date().toISOString(),
      noResume: true,
    });
    await expect(
      crm.transition(owner, applicationId, { status: 'responded', revision: 0 }),
    ).rejects.toThrow('changed');
    const row = await crm.application(owner, applicationId);
    expect(row.status).toBe('applied');
    expect(row.revision).toBe(1);
    expect(row.events.filter((e) => e.type === 'status_changed')).toHaveLength(1);
  });
  it('supports bounded filtered pages and does not leak other owners', async () => {
    const result = await crm.list(owner, { status: 'applied', q: 'Changed' });
    expect(result.total).toBe(1);
    expect(result.pageSize).toBe(20);
    expect((await crm.list('another-owner', {})).total).toBe(0);
    await expect(crm.list(owner, { page: 0 })).rejects.toThrow();
  });
  it('records notes and follow-ups with history and completes a follow-up once', async () => {
    const note = await crm.addNote(owner, applicationId, { content: '  Recruiter called  ' });
    expect(note.content).toBe('Recruiter called');
    const action = await crm.addAction(owner, applicationId, {
      title: 'Send portfolio',
      dueAt: '2026-11-05T10:00:00.000Z',
    });
    expect((await crm.list(owner, {})).items[0].actions[0].id).toBe(action.id);
    await crm.completeAction(owner, applicationId, action.id);
    await expect(crm.completeAction(owner, applicationId, action.id)).rejects.toThrow(
      'already completed',
    );
    expect((await crm.list(owner, {})).items[0].actions).toHaveLength(0);
    await expect(crm.addNote(owner, applicationId, { content: ' ' })).rejects.toThrow();
    for (const write of [
      () => crm.addNote('another-owner', applicationId, { content: 'Foreign note' }),
      () =>
        crm.addAction('another-owner', applicationId, {
          title: 'Foreign action',
          dueAt: '2026-11-05T10:00:00.000Z',
        }),
      () => crm.completeAction('another-owner', applicationId, action.id),
    ])
      await expect(write()).rejects.toThrow('Application not found');
    const row = await crm.application(owner, applicationId);
    expect(row.notes).toHaveLength(1);
    expect(row.actions).toHaveLength(1);
    const types = row.events.map((event) => event.type);
    for (const type of ['note_added', 'action_added', 'action_completed'])
      expect(types.filter((value) => value === type)).toHaveLength(1);
  });
  it('schedules an interview in a valid timezone and records its outcome once', async () => {
    const input = {
      type: 'technical',
      scheduledAt: '2026-11-06T10:00:00.000Z',
      timezone: 'Europe/Kyiv',
    };
    await expect(
      crm.addInterview(owner, applicationId, { ...input, timezone: 'Mars/Olympus' }),
    ).rejects.toThrow();
    const interview = await crm.addInterview(owner, applicationId, input);
    const outcome = { status: 'completed', outcome: 'Next round' };
    await expect(
      crm.updateInterview('another-owner', applicationId, interview.id, outcome),
    ).rejects.toThrow('Application not found');
    await crm.updateInterview(owner, applicationId, interview.id, outcome);
    await expect(crm.updateInterview(owner, applicationId, interview.id, outcome)).rejects.toThrow(
      'already resolved',
    );
    const row = await crm.application(owner, applicationId);
    expect(row.interviews).toHaveLength(1);
    expect(row.interviews[0]).toMatchObject(outcome);
    const types = row.events.map((event) => event.type);
    expect(types.filter((type) => type.startsWith('interview_')).sort()).toEqual([
      'interview_completed',
      'interview_scheduled',
    ]);
  });
  it('rejects invalid PDFs before creating artifacts', async () => {
    await expect(
      crm.upload(owner, {
        mimetype: 'application/pdf',
        buffer: Buffer.from('not a PDF'),
      } as Express.Multer.File),
    ).rejects.toThrow('valid PDF header');
    expect(await db.resumeArtifact.count({ where: { ownerId: owner } })).toBe(0);
  });
});

it('serializes details and contacts, rejects other owners and preserves the submitted snapshot', async () => {
  const a = await crm.createApplication(owner, { vacancyId, allowRepeat: true });
  const input = {
    revision: 0,
    salary: { amount: '2000.50', currency: 'usd', period: 'month' },
    url: 'https://example.com/jobs/1',
    location: 'Kyiv',
    workMode: 'hybrid',
    contacts: [{ name: 'Example Contact', channel: 'chat', link: null }],
  };
  await expect(crm.updateDetails('another-owner', a.id, input)).rejects.toThrow('changed');
  for (const bad of [
    { ...input, salary: { ...input.salary, amount: '-1' } },
    { ...input, url: 'javascript:alert(1)' },
  ])
    await expect(crm.updateDetails(owner, a.id, bad)).rejects.toThrow();
  const results = await Promise.allSettled([
    crm.updateDetails(owner, a.id, input),
    crm.updateDetails(owner, a.id, input),
  ]);
  expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  const saved = await crm.application(owner, a.id);
  expect(saved.salaryAmount?.toString()).toBe('2000.5');
  expect(saved.salaryCurrency).toBe('USD');
  expect(saved.contacts).toHaveLength(1);
  expect(saved.events.filter((e) => e.type === 'details_updated')).toHaveLength(1);
  const contact = { ...input.contacts[0], id: saved.contacts[0].id, name: 'Updated' };
  await expect(
    crm.updateDetails(owner, a.id, {
      ...input,
      revision: 1,
      contacts: [{ ...contact, id: randomUUID() }],
    }),
  ).rejects.toThrow();
  await crm.updateDetails(owner, a.id, { ...input, revision: 1, contacts: [contact] });
  const exported = await crm.exportData(owner);
  expect(exported.applications.find((x) => x.id === a.id)?.contacts[0]).toMatchObject(contact);
  await crm.updateDetails(owner, a.id, { ...input, revision: 2, contacts: [], salary: null });
  const cleared = await crm.application(owner, a.id);
  expect(cleared.contacts).toHaveLength(0);
  expect(cleared.salaryAmount).toBeNull();
  expect(cleared.vacancySnapshot).toEqual(a.vacancySnapshot);
});
it('keeps dated status changes and a correction without erasing the first event', async () => {
  const a = await crm.createApplication(owner, { vacancyId, allowRepeat: true });
  const at = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
  await crm.transition(owner, a.id, {
    status: 'applied',
    revision: 0,
    noResume: true,
    submittedAt: at(-60),
  });
  const when = at(-30);
  await crm.transition(owner, a.id, { status: 'responded', revision: 1, occurredAt: when });
  await expect(
    crm.transition(owner, a.id, { status: 'interview', revision: 2, occurredAt: at(-40) }),
  ).rejects.toThrow('date');
  await crm.transition(owner, a.id, { status: 'no_response', revision: 2 });
  await crm.transition(owner, a.id, { status: 'interview', reopen: true, revision: 3 });
  const saved = await crm.application(owner, a.id);
  expect(
    saved.events.find((e) => e.label === 'applied → responded')?.occurredAt.toISOString(),
  ).toBe(when);
  expect(saved.status).toBe('interview');
  expect(saved.events.filter((e) => e.type === 'status_changed')).toHaveLength(4);
});

it('matches duplicate links and companies atomically, and rolls back invalid resumes', async () => {
  const input = quickInput.parse({
    company: 'Example Labs',
    title: 'Platform Engineer',
    description: 'Synthetic description',
    url: 'https://example.com/jobs/45?utm_source=one&role=1',
  });
  await expect(
    saveQuickEntry(db, owner, {
      ...input,
      submission: { submittedAt: new Date().toISOString(), resumeId: randomUUID() },
    }),
  ).rejects.toThrow('Resume not found');
  expect(await db.company.count({ where: { ownerId: owner, name: input.company } })).toBe(0);
  expect(await db.vacancy.count({ where: { ownerId: owner, title: input.title } })).toBe(0);
  const parallel = await Promise.all([
    saveQuickEntry(db, owner, input),
    saveQuickEntry(db, owner, input),
  ]);
  expect(parallel.filter((r) => r.duplicate)).toHaveLength(1);
  expect(
    await saveQuickEntry(db, owner, {
      ...input,
      title: 'Another title',
      company: 'Different',
      url: 'https://example.com/jobs/45/?role=1&fbclid=ignored',
    }),
  ).toEqual({ duplicate: true });
  const repeat = { ...input, company: 'example   labs', url: 'https://example.com/jobs/99' };
  expect(await saveQuickEntry(db, owner, repeat)).toEqual({ duplicate: true });
  const second = await saveQuickEntry(db, owner, {
    ...repeat,
    allowRepeat: true,
    submission: { submittedAt: new Date().toISOString(), resumeId: null },
  });
  if (second.duplicate) throw Error('Override rejected');
  const row = await crm.application(owner, second.id);
  expect(row.status).toBe('applied');
  expect(row.noResume).toBe(true);
  expect(row.events.some((e) => e.type === 'status_changed')).toBe(true);
  expect(row.vacancy.company.name).toBe(input.company);
  expect(
    await db.company.count({
      where: { ownerId: owner, name: { contains: 'example', mode: 'insensitive' } },
    }),
  ).toBe(1);
});
