import { ConflictException } from '@nestjs/common';
import { z } from 'zod';
import type { Database } from './database';
import type { Prisma } from './generated/prisma/client';

export const version = z.object({ revision: z.number().int().nonnegative() });
export const deletion = version.extend({ confirm: z.literal(true) }).strict();
export const interviewTime = z.object({
  type: z.enum(['recruiter', 'technical', 'final', 'other']),
  scheduledAt: z.iso.datetime(),
  timezone: z
    .string()
    .max(100)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, 'Invalid timezone'),
});
export const activity = z.discriminatedUnion('kind', [
  version
    .extend({ kind: z.literal('note'), content: z.string().trim().min(1).max(10000) })
    .strict(),
  version
    .extend({
      kind: z.literal('action'),
      title: z.string().trim().min(1).max(300),
      dueAt: z.iso.datetime(),
    })
    .strict(),
  version
    .extend({
      kind: z.literal('interview'),
      ...interviewTime.shape,
      outcome: z.string().trim().max(2000),
    })
    .strict(),
  deletion.extend({ kind: z.enum(['delete_note', 'delete_action', 'delete_interview']) }),
]);
/** The caller has already checked the owner and the revision of the application. */
export async function scheduleInterview(
  tx: Prisma.TransactionClient,
  ownerId: string,
  applicationId: string,
  data: z.infer<typeof interviewTime>,
) {
  const interview = await tx.interview.create({
    data: { applicationId, ...data, scheduledAt: new Date(data.scheduledAt) },
  });
  await tx.applicationEvent.create({
    data: {
      applicationId,
      type: 'interview_scheduled',
      label: `${data.type} interview scheduled`,
      actor: ownerId,
      metadata: { interviewId: interview.id, scheduledAt: data.scheduledAt },
    },
  });
  return interview;
}
export function ensureChange(count: number) {
  if (!count) throw new ConflictException('Record changed or removed. Reload before retrying.');
  return { ok: true };
}
export async function touch(
  tx: Prisma.TransactionClient,
  ownerId: string,
  id: string,
  revision?: number,
) {
  ensureChange(
    (
      await tx.application.updateMany({
        where: { ownerId, id, revision },
        data: { revision: { increment: 1 } },
      })
    ).count,
  );
}
const labels = {
  note: 'Note updated',
  action: 'Action updated',
  interview: 'Interview updated',
  delete_note: 'Note deleted',
  delete_action: 'Action deleted',
  delete_interview: 'Interview deleted',
};
export function changeActivity(
  db: Database,
  ownerId: string,
  applicationId: string,
  id: string,
  input: z.infer<typeof activity>,
) {
  return db.$transaction(async (tx) => {
    await touch(tx, ownerId, applicationId, input.revision);
    const where = { id, applicationId, application: { ownerId } };
    let change: { count: number };
    switch (input.kind) {
      case 'note':
        change = await tx.note.updateMany({ where, data: { content: input.content } });
        break;
      case 'action':
        change = await tx.nextAction.updateMany({
          where,
          data: { title: input.title, dueAt: new Date(input.dueAt) },
        });
        break;
      case 'interview':
        change = await tx.interview.updateMany({
          where,
          data: {
            type: input.type,
            timezone: input.timezone,
            scheduledAt: new Date(input.scheduledAt),
            outcome: input.outcome,
          },
        });
        break;
      case 'delete_note':
        change = await tx.note.deleteMany({ where });
        break;
      case 'delete_action':
        change = await tx.nextAction.deleteMany({ where });
        break;
      case 'delete_interview':
        change = await tx.interview.deleteMany({ where });
        break;
    }
    ensureChange(change.count);
    await tx.applicationEvent.create({
      data: {
        applicationId,
        type: input.kind.startsWith('delete_')
          ? input.kind.slice(7) + '_deleted'
          : input.kind + '_updated',
        label: labels[input.kind],
        actor: ownerId,
        metadata: { id },
      },
    });
    return { ok: true };
  });
}
export async function deleteRecord(
  db: Database,
  ownerId: string,
  kind: 'companies' | 'vacancies' | 'applications',
  id: string,
  revision: number,
) {
  const where = { id, ownerId, revision };
  if (kind === 'applications')
    return ensureChange((await db.application.deleteMany({ where })).count);
  try {
    const result =
      kind === 'companies'
        ? await db.company.deleteMany({ where: { ...where, vacancies: { none: {} } } })
        : await db.vacancy.deleteMany({ where: { ...where, applications: { none: {} } } });
    if (result.count) return { ok: true };
    const exists =
      kind === 'companies' ? await db.company.count({ where }) : await db.vacancy.count({ where });
    ensureChange(exists);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'P2003')) throw error;
  }
  throw new ConflictException(
    kind === 'companies'
      ? 'Move or delete linked vacancies first.'
      : 'Delete linked applications first or archive the vacancy.',
  );
}
