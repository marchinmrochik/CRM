import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { CrmService } from '../apps/api/src/crm.service';
import { Database } from '../apps/api/src/database';
import { NotificationService } from '../apps/api/src/notifications/notification.service';
import type { Message } from '../apps/api/src/notifications/sender';
import { SettingsService } from '../apps/api/src/settings.service';

const db = new Database();
const crm = new CrmService(db);
const settings = new SettingsService(db);
const owner = `notification-test-${randomUUID()}`;
const send = vi.fn<(message: Message) => Promise<void>>();
let questions = 0;
const plans = {
  plan: () => Promise.resolve({ plan: { work: { reviews: questions, fresh: 0 } } }) as never,
};
/** A new service has no memory of the previous one, like a worker after a restart. */
const worker = (supported = true) =>
  new NotificationService(db, settings, plans, { supported, send });
const at = (minutes: number) => new Date(Date.UTC(2027, 0, 10, 10, minutes));
let applicationId = '';

beforeAll(async () => {
  const company = await crm.saveCompany(owner, { name: 'Synthetic Notice Company' });
  const vacancy = await crm.saveVacancy(owner, {
    companyId: company.id,
    title: 'Secret role',
    description: 'Synthetic',
  });
  applicationId = (await crm.createApplication(owner, { vacancyId: vacancy.id })).id;
  await settings.update(owner, 'application.notifications', {
    version: 0,
    value: { enabled: true, everyMinutes: 60 },
  });
});
beforeEach(async () => {
  questions = 0;
  send.mockReset().mockResolvedValue();
  await db.sentNotification.deleteMany({ where: { ownerId: owner } });
  await db.nextAction.deleteMany({ where: { applicationId } });
  await db.interview.deleteMany({ where: { applicationId } });
});
afterAll(async () => {
  const where = { ownerId: owner };
  await db.sentNotification.deleteMany({ where });
  await db.application.deleteMany({ where });
  await db.vacancy.deleteMany({ where });
  await db.company.deleteMany({ where });
  await db.setting.deleteMany({ where });
  await db.$disconnect();
});

describe('stored notifications', () => {
  it('neither repeat nor get lost after a restart, also with two workers', async () => {
    questions = 3;
    await db.nextAction.create({
      data: { applicationId, title: 'Private title', dueAt: at(-10) },
    });
    const shown = await Promise.all([worker().run(owner, at(0)), worker().run(owner, at(0))]);
    expect(shown.sort()).toEqual([0, 1]);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        body: 'Questions to study: 3. Applications waiting for you: 1.',
        tag: 'summary',
      }),
    );
    expect(JSON.stringify(send.mock.calls)).not.toMatch(/Private|Secret|Synthetic/);
    expect(await worker().run(owner, at(59))).toBe(0);
    expect(await worker().run(owner, at(60))).toBe(1);
  });
  it('try an interview again when Windows refused it', async () => {
    await db.interview.create({
      data: { applicationId, type: 'Technical', timezone: 'UTC', scheduledAt: at(50) },
    });
    send.mockRejectedValueOnce(new Error('refused'));
    expect(await worker().run(owner, at(0))).toBe(0);
    expect(await worker().run(owner, at(1))).toBe(1);
    expect(await worker().run(owner, at(2))).toBe(0);
  });
  it('do nothing on a system that cannot show them', async () => {
    questions = 3;
    expect(await worker(false).run(owner, at(0))).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(await db.sentNotification.count({ where: { ownerId: owner } })).toBe(0);
  });
});
