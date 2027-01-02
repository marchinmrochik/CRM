import type { Database } from './database';

/** The newest resume draft made for the vacancy of an application. */
export const latestDraft = (db: Database, ownerId: string, vacancyId: string) =>
  db.resumeDraft.findFirst({
    where: { ownerId, vacancySnapshot: { path: ['id'], equals: vacancyId } },
    orderBy: { createdAt: 'desc' },
  });
