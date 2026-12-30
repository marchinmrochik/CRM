import { describe, expect, it } from 'vitest';
import {
  isQuiet,
  notificationSettings,
  notificationsFor,
  summaryKey,
  type Due,
} from '../apps/api/src/notifications/notification.domain';

const settings = notificationSettings.parse({ enabled: true, timezone: 'Europe/Kyiv' });
const due: Due = { questions: 5, applications: 2, interviews: [] };
const noon = new Date('2027-01-10T10:00:00Z');
const none = new Map<string, Date>();
const minutesAgo = (minutes: number) => new Date(noon.getTime() - minutes * 60000);

describe('notifications', () => {
  it('send one summary with numbers only, and the next one after the chosen interval', () => {
    expect(notificationsFor(settings, due, none, noon)).toEqual([
      {
        key: summaryKey,
        body: 'Questions to study: 5. Applications waiting for you: 2.',
        path: '/preparation/session',
      },
    ]);
    const sent = (minutes: number) => new Map([[summaryKey, minutesAgo(minutes)]]);
    expect(notificationsFor(settings, due, sent(119), noon)).toEqual([]);
    expect(notificationsFor(settings, due, sent(120), noon)).toHaveLength(1);
    // A computer that slept for two days gets one message, not one for every missed interval.
    expect(notificationsFor(settings, due, sent(2880), noon)).toHaveLength(1);
  });
  it('stay silent when nothing is due or when they are turned off', () => {
    const nothing = { ...due, questions: 0, applications: 0 };
    expect(notificationsFor(settings, nothing, none, noon)).toEqual([]);
    expect(notificationsFor({ ...settings, enabled: false }, due, none, noon)).toEqual([]);
    expect(notificationSettings.parse({}).enabled).toBe(false);
  });
  it('open Today when only applications wait, and can hide the numbers', () => {
    const [found] = notificationsFor(
      { ...settings, neutral: true, language: 'ru' },
      { ...due, questions: 0 },
      none,
      noon,
    );
    expect(found).toMatchObject({ path: '/today', body: 'На сегодня есть дела.' });
  });
  it('respect quiet hours across midnight and on days with a clock change', () => {
    const quiet = (time: string, change = {}) =>
      isQuiet({ ...settings, ...change }, new Date(time));
    expect(quiet('2027-01-10T18:59:00Z')).toBe(false);
    expect(quiet('2027-01-10T19:00:00Z')).toBe(true);
    expect(quiet('2027-01-10T23:30:00Z')).toBe(true);
    expect(quiet('2027-01-11T06:59:00Z')).toBe(true);
    expect(quiet('2027-01-11T07:00:00Z')).toBe(false);
    // Summer time starts on 28 March: 9:00 in Kyiv is an hour earlier in UTC.
    expect(quiet('2027-03-28T05:59:00Z')).toBe(true);
    expect(quiet('2027-03-28T06:00:00Z')).toBe(false);
    const day = { quietFrom: '12:00', quietTo: '14:00' };
    expect(quiet('2027-01-10T11:00:00Z', day)).toBe(true);
    expect(quiet('2027-01-10T12:00:00Z', day)).toBe(false);
    expect(quiet('2027-01-10T23:00:00Z', { quietFrom: '09:00' })).toBe(false);
  });
  it('announce an interview once, an hour before, also in quiet hours', () => {
    const night = new Date('2027-01-10T20:00:00Z');
    const interview = (minutes: number) => ({
      id: 'one',
      applicationId: 'application',
      scheduledAt: new Date(night.getTime() + minutes * 60000),
    });
    const found = (minutes: number, sent = none) =>
      notificationsFor(settings, { ...due, interviews: [interview(minutes)] }, sent, night);
    expect(found(61)).toEqual([]);
    expect(found(0)).toEqual([]);
    const [first] = found(45);
    expect(first).toMatchObject({
      body: 'Your interview starts in 45 min.',
      path: '/applications/application',
    });
    expect(found(45, new Map([[first.key, night]]))).toEqual([]);
    // Another time makes it another event.
    expect(found(30, new Map([[first.key, night]]))).toHaveLength(1);
  });
});
