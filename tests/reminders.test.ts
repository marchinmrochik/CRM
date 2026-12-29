import { expect, it } from 'vitest';
import { periods, schedule, timeZone } from '../apps/api/src/reminders';

const defaults = periods.parse({});
const application = { id: 'app', submittedAt: new Date('2026-03-07T17:00:00Z'), events: [] };
it('counts local calendar dates even across a 23-hour or a 25-hour day', () => {
  const remaining = (start: string, end: string) =>
    schedule(
      'America/New_York',
      defaults,
      new Date(end),
    )({ ...application, submittedAt: new Date(start) }).map((i) => i.daysLeft);
  expect(remaining('2026-03-07T17:00Z', '2026-03-14T03:59:59Z')).toEqual([1, 15]);
  expect(remaining('2026-03-07T17:00Z', '2026-03-14T04:00Z')).toEqual([0, 14]);
  expect(remaining('2026-10-31T05:00Z', '2026-11-07T04:59Z')).toEqual([1, 15]);
  expect(remaining('2026-10-31T05:00Z', '2026-11-07T05:00Z')).toEqual([0, 14]);
  expect(remaining('2026-10-31T05:00Z', '2026-11-21T05:00Z')).toEqual([-14, 0]);
});
it('keeps a dismissal tied to one kind on one submission and recomputes pending dates', () => {
  const day = new Date('2026-03-30T12:00Z');
  const due = schedule('Europe/Kyiv', periods.parse({ followUpDays: 10, silenceDays: 20 }), day);
  expect(due({ ...application, submittedAt: null })).toEqual([]);
  const dismissed = {
    type: 'reminder_dismissed',
    id: 'dismissed',
    metadata: { eventId: 'app', kind: 'silence' },
    occurredAt: day,
  };
  expect(due({ ...application, events: [dismissed] })).toEqual([
    { eventId: 'app', kind: 'follow_up', dueDate: '2026-03-17', daysLeft: -13 },
  ]);
  const next = { type: 'status_changed', id: 'new', metadata: { to: 'applied' }, occurredAt: day };
  expect(due({ ...application, events: [next, dismissed] }).map((item) => item.daysLeft)).toEqual([
    10, 20,
  ]);
  expect(timeZone.safeParse('Mars/Olympus').success).toBe(false);
  for (const followUpDays of [-1, 0, 1.5, 366])
    expect(periods.safeParse({ followUpDays }).success).toBe(false);
});
