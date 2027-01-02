import { activity, changeActivity, deleteRecord, deletion } from '../apps/api/src/record-changes';
import { quickInput, saveQuickEntry } from '../apps/api/src/quick-entry';
import { sourceOfLink } from '../apps/api/src/vacancy-source';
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
      { revision: 0, companyId, title: 'Changed role', description: 'Edited description' },
      vacancyId,
    );
    const row = await crm.application(owner, applicationId);
    expect(row.vacancySnapshot).toMatchObject({
      title: 'Senior React',
      description: 'Original description',
    });
    expect(row.vacancy.description).toBe('Edited description');
  });
  it('edits a vacancy of an archived company without moving other vacancies there', async () => {
    const archived = await crm.saveCompany(owner, { name: 'Synthetic Archived Company' });
    const input = { companyId: archived.id, title: 'Role', description: 'Description' };
    const { id } = await crm.saveVacancy(owner, input);
    await db.company.update({ where: { id: archived.id }, data: { archived: true } });
    const saved = await crm.saveVacancy(owner, { ...input, title: 'Edited role', revision: 0 }, id);
    expect(saved).toMatchObject({ companyId: archived.id, title: 'Edited role' });
    const refusal = 'Cannot add a vacancy to an archived company.';
    await expect(crm.saveVacancy(owner, input)).rejects.toThrow(refusal);
    await expect(crm.saveVacancy(owner, { ...input, revision: 0 }, vacancyId)).rejects.toThrow(
      refusal,
    );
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
    const { revision } = await crm.application(owner, applicationId);
    await crm.completeAction(owner, applicationId, action.id, { revision });
    await expect(
      crm.completeAction(owner, applicationId, action.id, { revision: revision + 1 }),
    ).rejects.toThrow('already completed');
    expect((await crm.list(owner, {})).items[0].actions).toHaveLength(0);
    await expect(crm.addNote(owner, applicationId, { content: ' ' })).rejects.toThrow();
    for (const write of [
      () => crm.addNote('another-owner', applicationId, { content: 'Foreign note' }),
      () =>
        crm.addAction('another-owner', applicationId, {
          title: 'Foreign action',
          dueAt: '2026-11-05T10:00:00.000Z',
        }),
      () => crm.completeAction('another-owner', applicationId, action.id, { revision }),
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
    const { revision } = await crm.application(owner, applicationId);
    const outcome = { status: 'completed', outcome: 'Next round' };
    await expect(
      crm.updateInterview('another-owner', applicationId, interview.id, { ...outcome, revision }),
    ).rejects.toThrow('Application not found');
    await crm.updateInterview(owner, applicationId, interview.id, { ...outcome, revision });
    await expect(
      crm.updateInterview(owner, applicationId, interview.id, {
        ...outcome,
        revision: revision + 1,
      }),
    ).rejects.toThrow('already resolved');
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

it('adds the interview together with its status and refuses a date with another status', async () => {
  const input = quickInput.parse({
    company: 'Date Labs',
    title: 'Dated Engineer',
    description: 'Synthetic description',
    submission: { submittedAt: new Date(Date.now() - 3600000).toISOString(), resumeId: null },
  });
  const added = await saveQuickEntry(db, owner, input);
  if (added.duplicate) throw Error('Unexpected duplicate');
  const interview = {
    type: 'technical',
    scheduledAt: '2027-03-01T10:00:00.000Z',
    timezone: 'Europe/Kyiv',
  };
  const { revision } = await crm.application(owner, added.id);
  await expect(
    crm.transition(owner, added.id, { status: 'responded', revision, interview }),
  ).rejects.toThrow('highlighted');
  await crm.transition(owner, added.id, { status: 'interview', revision, interview });
  const row = await crm.application(owner, added.id);
  expect(row.status).toBe('interview');
  expect(row.interviews).toMatchObject([{ type: 'technical', timezone: 'Europe/Kyiv' }]);
  expect(row.events.map((event) => event.type)).toContain('interview_scheduled');
});
it('takes the source from the link and keeps the channel; both can be corrected later', async () => {
  const input = quickInput.parse({
    company: 'Channel Labs',
    title: 'Channel Engineer',
    description: 'Synthetic description',
    url: 'https://jobs.dou.ua/companies/channel/vacancies/1/',
    channel: 'referral',
  });
  const added = await saveQuickEntry(db, owner, input);
  if (added.duplicate) throw Error('Unexpected duplicate');
  const row = await crm.application(owner, added.id);
  expect(row.channel).toBe('referral');
  expect(row.vacancy.source).toBe('DOU');
  expect(row.vacancySnapshot).toMatchObject({ source: 'DOU' });
  await crm.updateDetails(owner, added.id, {
    revision: row.revision,
    location: 'Unknown',
    workMode: 'remote',
    url: null,
    salary: null,
    contacts: [],
    source: 'Meetup',
    channel: 'direct',
  });
  const saved = await crm.application(owner, added.id);
  expect(saved).toMatchObject({ channel: 'direct', vacancy: { source: 'Meetup' } });
  expect(saved.vacancySnapshot).toMatchObject({ source: 'Meetup', title: input.title });
});
it.each([
  ['https://www.linkedin.com/jobs/view/1', 'LinkedIn'],
  ['https://djinni.co/jobs/1-role/', 'Djinni'],
  ['https://boards.greenhouse.io/example/jobs/1', 'Greenhouse'],
  ['https://careers.example.com/roles/1', 'careers.example.com'],
  ['https://notlinkedin.com/1', 'notlinkedin.com'],
  ['', null],
  ['not a link', null],
])('names the source of %s', (link, name) => {
  expect(sourceOfLink(link)).toBe(name);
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
  const linkless = quickInput.parse({ ...input, title: 'From a message', url: '' });
  const message = await saveQuickEntry(db, owner, linkless);
  if (message.duplicate) throw Error('A vacancy without a link was refused');
  expect((await crm.application(owner, message.id)).url).toBeNull();
  expect(await saveQuickEntry(db, owner, linkless)).toEqual({ duplicate: true });
  expect(
    await db.company.count({
      where: { ownerId: owner, name: { contains: 'example', mode: 'insensitive' } },
    }),
  ).toBe(1);
});

it('prevents stale edits, cross-owner deletion and loss of shared submission evidence', async () => {
  const c = await crm.saveCompany(owner, { name: 'Example revisions' });
  const v = await crm.saveVacancy(owner, {
    companyId: c.id,
    title: 'Example revisions',
    description: 'Keep me',
  });
  const a = await crm.createApplication(owner, { vacancyId: v.id });
  const b = await crm.createApplication(owner, { vacancyId: v.id, allowRepeat: true });
  const artifact = await db.resumeArtifact.create({
    data: {
      ownerId: owner,
      name: 'Synthetic.pdf',
      storageKey: randomUUID() + '.pdf',
      size: 5,
      checksum: 'synthetic',
    },
  });
  try {
    for (const app of [a, b])
      await crm.transition(owner, app.id, {
        status: 'applied',
        submittedAt: new Date().toISOString(),
        resumeId: artifact.id,
        revision: 0,
      });
    await crm.saveCompany(owner, { name: 'Renamed', revision: 0 }, c.id);
    await expect(crm.saveCompany(owner, { name: 'Stale', revision: 0 }, c.id)).rejects.toThrow(
      'changed',
    );
    await expect(
      crm.saveVacancy(
        owner,
        { companyId: c.id, title: 'Stale', description: 'Stale', revision: 3 },
        v.id,
      ),
    ).rejects.toThrow('changed');
    expect(deletion.safeParse({ revision: 1 }).success).toBe(false);
    expect(activity.safeParse({ kind: 'delete_note', revision: 1 }).success).toBe(false);
    await expect(deleteRecord(db, owner, 'companies', c.id, 1)).rejects.toThrow('vacancies');
    await expect(deleteRecord(db, owner, 'vacancies', v.id, 0)).rejects.toThrow('applications');
    const n = await crm.addNote(owner, a.id, { content: 'First' });
    const action = await crm.addAction(owner, a.id, {
      title: 'Call',
      dueAt: new Date().toISOString(),
    });
    const interview = await crm.addInterview(owner, a.id, {
      type: 'other',
      scheduledAt: new Date().toISOString(),
      timezone: 'UTC',
    });
    const edit = { kind: 'note' as const, revision: 4, content: 'Second' };
    await expect(changeActivity(db, 'another-owner', a.id, n.id, edit)).rejects.toThrow('changed');
    await expect(changeActivity(db, owner, b.id, n.id, { ...edit, revision: 1 })).rejects.toThrow(
      'changed',
    );
    await changeActivity(db, owner, a.id, n.id, edit);
    await expect(changeActivity(db, owner, a.id, n.id, edit)).rejects.toThrow('changed');
    await changeActivity(db, owner, a.id, action.id, {
      kind: 'action',
      title: 'New call',
      dueAt: new Date().toISOString(),
      revision: 5,
    });
    await changeActivity(db, owner, a.id, interview.id, {
      kind: 'interview',
      type: 'technical',
      scheduledAt: new Date().toISOString(),
      timezone: 'UTC',
      outcome: '',
      revision: 6,
    });
    await changeActivity(db, owner, a.id, n.id, {
      kind: 'delete_note',
      revision: 7,
      confirm: true,
    });
    const current = await crm.application(owner, a.id);
    expect(current.notes).toHaveLength(0);
    expect(current.actions[0].title).toBe('New call');
    expect(current.interviews[0].type).toBe('technical');
    expect(current.events.some((e) => e.type === 'note_deleted')).toBe(true);
    await expect(deleteRecord(db, 'another-owner', 'applications', a.id, 8)).rejects.toThrow(
      'changed',
    );
    await expect(deleteRecord(db, owner, 'applications', a.id, 7)).rejects.toThrow('changed');
    await deleteRecord(db, owner, 'applications', a.id, 8);
    expect((await crm.application(owner, b.id)).resume?.id).toBe(artifact.id);
    expect(await db.applicationEvent.count({ where: { applicationId: a.id } })).toBe(0);
    await deleteRecord(db, owner, 'applications', b.id, 1);
    await deleteRecord(db, owner, 'vacancies', v.id, 0);
    await deleteRecord(db, owner, 'companies', c.id, 1);
  } finally {
    await db.application.deleteMany({ where: { ownerId: owner, id: { in: [a.id, b.id] } } });
    await db.resumeArtifact.deleteMany({ where: { ownerId: owner, id: artifact.id } });
  }
});

it('filters, sorts and bounds 500 lightweight cards without returning descriptions', async () => {
  const team = 'board-' + randomUUID();
  const company = await crm.saveCompany(team, { name: 'Synthetic Board' });
  try {
    const v = await crm.saveVacancy(team, {
      companyId: company.id,
      title: 'Board Engineer',
      source: 'Example',
      description: 'x'.repeat(60000),
    });
    const day = Date.UTC(2026, 0, 1);
    await db.application.createMany({
      data: Array.from({ length: 500 }, (_, i) => ({
        ownerId: team,
        vacancyId: v.id,
        vacancySnapshot: { title: 'Board Engineer' },
        status: 'applied' as const,
        submittedAt: new Date(day + i * 86400000),
        noResume: true,
      })),
    });
    const start = performance.now();
    const board = await crm.list(team, { view: 'board', q: 'board', sort: 'submitted' });
    expect(performance.now() - start).toBeLessThan(5000);
    expect(board.items).toHaveLength(500);
    expect(board.items[0].submittedAt?.getTime()).toBe(day + 499 * 86400000);
    expect(board.items[0].vacancy).not.toHaveProperty('description');
    expect(board.sources).toEqual(['Example']);
    expect(JSON.stringify(board).length).toBeLessThan(250000);
    expect(
      (
        await crm.list(team, {
          source: 'Example',
          from: '2026-01-01',
          to: '2026-01-31',
          resume: 'none',
          sort: 'company',
        })
      ).total,
    ).toBe(31);
    expect((await crm.list(team, { source: 'Different' })).total).toBe(0);
    expect((await crm.list(team, { resume: randomUUID() })).total).toBe(0);
    expect((await crm.list(team, { page: 25, sort: 'oldest' })).items).toHaveLength(20);
    await expect(crm.list(team, { from: '2026-01-02', to: '2026-01-01' })).rejects.toThrow(
      'End date',
    );
    await expect(crm.list(team, { from: '2026-02-30' })).rejects.toThrow();
  } finally {
    await db.application.deleteMany({ where: { ownerId: team } });
    await db.vacancy.deleteMany({ where: { ownerId: team } });
    await db.company.deleteMany({ where: { ownerId: team } });
  }
});
