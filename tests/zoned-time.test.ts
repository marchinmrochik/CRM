import { describe, expect, it } from 'vitest';
import { fromZone, sameClock, toZone } from '../apps/web/lib/zoned-time';

describe('the time of an interview in its own time zone', () => {
  it.each([
    ['2026-01-15T15:00', 'Europe/Kyiv', '2026-01-15T13:00:00.000Z'],
    ['2026-07-15T15:00', 'Europe/Kyiv', '2026-07-15T12:00:00.000Z'],
    ['2026-01-15T22:30', 'America/New_York', '2026-01-16T03:30:00.000Z'],
    ['2026-03-01T09:15', 'Asia/Kolkata', '2026-03-01T03:45:00.000Z'],
    // One hour after the clocks went forward and one hour before they go back.
    ['2026-03-29T04:30', 'Europe/Kyiv', '2026-03-29T01:30:00.000Z'],
    ['2026-10-25T02:30', 'Europe/Kyiv', '2026-10-24T23:30:00.000Z'],
  ])('%s in %s', (local, timezone, moment) => {
    expect(fromZone(local, timezone)).toBe(moment);
    expect(toZone(moment, timezone)).toBe(local);
  });
  it('compares clocks and refuses an unknown zone', () => {
    expect(sameClock('2026-01-15T13:00:00Z', 'Europe/Kyiv', 'Europe/Helsinki')).toBe(true);
    expect(sameClock('2026-01-15T13:00:00Z', 'Europe/Kyiv', 'UTC')).toBe(false);
    expect(() => fromZone('2026-01-15T15:00', 'Kyiv time')).toThrow('Write a time zone');
  });
});
