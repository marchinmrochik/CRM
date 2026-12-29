import { z } from 'zod';

const days = z.number().int().min(1).max(365);
export const periods = z
  .object({ followUpDays: days.default(7), silenceDays: days.default(21) })
  .strict();
export const timeZone = z
  .string()
  .min(1)
  .max(100)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  });
export const reminderKind = z.enum(['follow_up', 'silence']);
type Periods = z.infer<typeof periods>;
type Kind = z.infer<typeof reminderKind>;
type Event = { id: string; type: string; occurredAt: Date; metadata: unknown };
type Row = { id: string; submittedAt: Date | null; events: Event[] };
const metadata = (event: Event) =>
  event.metadata as { to?: string; kind?: Kind; eventId?: string } | null;

// Work with calendar dates in the browser's zone. Local days can have 23 or 25 hours.
export function schedule(zone: string, settings: Periods, now: Date) {
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const ordinal = (date: Date) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(date).map((part) => [part.type, part.value]),
    );
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86400000;
  };
  const today = ordinal(now);
  return (row: Row) => {
    if (!row.submittedAt) return [];
    // Newest events first. Older imports may have a submission date without an event.
    const latest = row.events.find(
      (e) => e.type === 'status_changed' && metadata(e)?.to === 'applied',
    );
    const eventId = latest?.id ?? row.id;
    const start = ordinal(latest?.occurredAt ?? row.submittedAt);
    const due = (kind: Kind, delay: number) => ({
      kind,
      eventId,
      dueDate: new Date((start + delay) * 86400000).toISOString().slice(0, 10),
      daysLeft: start + delay - today,
    });
    return [due('follow_up', settings.followUpDays), due('silence', settings.silenceDays)].filter(
      (item) =>
        !row.events.some(
          (e) =>
            e.type === 'reminder_dismissed' &&
            metadata(e)?.eventId === eventId &&
            metadata(e)?.kind === item.kind,
        ),
    );
  };
}
