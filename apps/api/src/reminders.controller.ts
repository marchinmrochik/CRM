import {
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { Owner } from './owner';
import { parse } from './crm.service';
import { Database } from './database';
import { SettingsService } from './settings.service';
import { touch, version } from './record-changes';
import { reminderKind, schedule, timeZone } from './reminders';

const events = {
  where: { type: { in: ['status_changed', 'reminder_dismissed'] } },
  select: { id: true, type: true, occurredAt: true, metadata: true },
  orderBy: [
    { recordedAt: 'desc' as const },
    { occurredAt: 'desc' as const },
    { id: 'desc' as const },
  ],
};
const filter = z
  .object({ zone: timeZone, id: z.uuid().optional(), pending: z.literal('1').optional() })
  .strict();
const dismissal = version
  .extend({ eventId: z.string().min(1).max(100), kind: reminderKind, zone: timeZone })
  .strict();
/** Applications without an answer whose follow-up or "no response" day has come. */
export async function dueReminders(
  db: Database,
  settings: SettingsService,
  owner: string,
  zone: string,
  now: Date,
) {
  const { value } = await settings.get(owner, 'application.reminders');
  const reminders = schedule(zone, value, now);
  const rows = await db.application.findMany({
    where: { ownerId: owner, status: 'applied' },
    select: { id: true, submittedAt: true, events },
  });
  return rows.filter((row) => reminders(row).some((item) => item.daysLeft <= 0));
}
@Controller('api/v1/reminders')
export class RemindersController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}
  @Get() async list(@Owner() ownerId: string, @Query() query: unknown) {
    const { zone, id, pending } = parse(filter, query);
    const { value } = await this.settings.get(ownerId, 'application.reminders');
    const reminders = schedule(zone, value, new Date());
    const rows = await this.db.application.findMany({
      where: { ownerId, status: 'applied', id },
      select: {
        id: true,
        revision: true,
        submittedAt: true,
        events,
        vacancy: { select: { title: true, company: { select: { name: true } } } },
      },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.flatMap((row) => {
      const items = reminders(row).filter((item) => id || item.daysLeft <= 0);
      return items.length || pending
        ? [
            {
              id: row.id,
              revision: row.revision,
              title: row.vacancy.title,
              company: row.vacancy.company.name,
              items,
            },
          ]
        : [];
    });
  }
  @Post(':id/dismiss') async dismiss(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { zone, revision, kind, eventId } = parse(dismissal, body);
    const { value } = await this.settings.get(ownerId, 'application.reminders');
    return this.db.$transaction(async (tx) => {
      await touch(tx, ownerId, id, revision);
      const row = await tx.application.findFirst({
        where: { ownerId, id, status: 'applied' },
        select: { id: true, submittedAt: true, events },
      });
      if (
        !row ||
        !schedule(
          zone,
          value,
          new Date(),
        )(row).some((item) => item.kind === kind && item.eventId === eventId && item.daysLeft <= 0)
      )
        throw new ConflictException('Application changed. Reload before retrying.');
      await tx.applicationEvent.create({
        data: {
          applicationId: id,
          type: 'reminder_dismissed',
          actor: ownerId,
          metadata: { kind, eventId },
          label: kind === 'follow_up' ? 'Follow-up dismissed' : 'No response suggestion dismissed',
        },
      });
      return { ok: true };
    });
  }
}
