import type { Database } from '../apps/api/src/database';
import { quickInput, saveQuickEntry } from '../apps/api/src/quick-entry';

/** Saves a vacancy the way the app does and returns its application. */
export async function addApplication(
  db: Database,
  ownerId: string,
  fields: { company: string; title: string; description?: string; source?: string },
) {
  const input = quickInput.parse({ description: 'Synthetic description', ...fields });
  const added = await saveQuickEntry(db, ownerId, { ...input, allowRepeat: true });
  if (added.duplicate) throw new Error('The synthetic vacancy was refused.');
  return db.application.findUniqueOrThrow({
    where: { id: added.id },
    include: { vacancy: true },
  });
}
