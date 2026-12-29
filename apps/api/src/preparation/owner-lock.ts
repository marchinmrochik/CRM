import type { Prisma } from '../generated/prisma/client';

/** Changes that check for duplicates wait for each other, so a double click cannot pass twice. */
export async function lockPreparation(tx: Prisma.TransactionClient, ownerId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`preparation:${ownerId}`}))`;
}
