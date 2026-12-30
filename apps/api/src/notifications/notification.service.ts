import type { Database } from '../database';
import type { PlanService } from '../preparation/plan.service';
import { dueReminders } from '../reminders.controller';
import type { SettingsService } from '../settings.service';
import { terminal } from '../domain';
import {
  interviewMinutes,
  notificationsFor,
  summaryKey,
  testText,
  type Due,
  type Notification,
} from './notification.domain';
import type { Sender } from './sender';

const key = 'application.notifications' as const;
const forgetAfter = 30 * 86400000;

/** Runs in the worker. What was shown is stored, so a restart neither repeats nor loses it. */
export class NotificationService {
  constructor(
    private readonly db: Database,
    private readonly settings: SettingsService,
    private readonly plans: Pick<PlanService, 'plan'>,
    private readonly sender: Sender,
  ) {}
  /** Shows what is due. Returns the number of messages that the system accepted. */
  async run(ownerId: string, now = new Date()) {
    const { value, valid } = await this.settings.get(ownerId, key);
    if (!valid || !value.enabled || !this.sender.supported) return 0;
    const [due, rows] = await Promise.all([
      this.due(ownerId, value.timezone, now),
      this.db.sentNotification.findMany({ where: { ownerId } }),
    ]);
    const sent = new Map(rows.map((row) => [row.key, row.sentAt]));
    let shown = 0;
    for (const notification of notificationsFor(value, due, sent, now)) {
      if (!(await this.claim(ownerId, notification, sent.get(notification.key), now))) continue;
      try {
        await this.sender.send({ ...notification, tag: notification.key.slice(0, 60) });
        shown++;
      } catch {
        // An interview is tried again a minute later, a summary after its usual interval.
        if (notification.key !== summaryKey)
          await this.db.sentNotification.deleteMany({
            where: { ownerId, key: notification.key },
          });
      }
    }
    if (shown)
      await this.db.sentNotification.deleteMany({
        where: {
          ownerId,
          key: { not: summaryKey },
          sentAt: { lt: new Date(now.getTime() - forgetAfter) },
        },
      });
    return shown;
  }
  async test(ownerId: string) {
    const { value } = await this.settings.get(ownerId, key);
    await this.sender.send({ body: testText(value.language), path: '/settings', tag: 'test' });
  }
  /** Written before the message is shown. Of two workers only one gets it. */
  private async claim(
    ownerId: string,
    { key: name }: Notification,
    before: Date | undefined,
    now: Date,
  ) {
    const { count } = before
      ? await this.db.sentNotification.updateMany({
          where: { ownerId, key: name, sentAt: before },
          data: { sentAt: now },
        })
      : await this.db.sentNotification.createMany({
          data: { ownerId, key: name, sentAt: now },
          skipDuplicates: true,
        });
    return count > 0;
  }
  private async due(ownerId: string, timezone: string, now: Date): Promise<Due> {
    const open = { ownerId, status: { notIn: [...terminal] as never[] } };
    const [{ plan }, actions, reminders, interviews] = await Promise.all([
      this.plans.plan(ownerId, now),
      this.db.nextAction.findMany({
        where: { completedAt: null, dueAt: { lte: now }, application: open },
        select: { applicationId: true },
      }),
      dueReminders(this.db, this.settings, ownerId, timezone, now),
      this.db.interview.findMany({
        where: {
          status: 'scheduled',
          application: open,
          scheduledAt: { gt: now, lte: new Date(now.getTime() + interviewMinutes * 60000) },
        },
        select: { id: true, applicationId: true, scheduledAt: true },
        orderBy: { scheduledAt: 'asc' },
      }),
    ]);
    return {
      questions: plan ? plan.work.reviews + plan.work.fresh : 0,
      applications: new Set([
        ...actions.map((action) => action.applicationId),
        ...reminders.map((row) => row.id),
      ]).size,
      interviews,
    };
  }
}
