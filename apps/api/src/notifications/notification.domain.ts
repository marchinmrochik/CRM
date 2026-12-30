import { z } from 'zod';
import { timeZone } from '../reminders';

export const notificationLanguages = ['en', 'ru', 'uk'] as const;
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const notificationSettings = z
  .object({
    enabled: z.boolean().default(false),
    everyMinutes: z.number().int().min(15).max(1440).default(120),
    /** The same time twice means that there are no quiet hours. */
    quietFrom: clock.default('21:00'),
    quietTo: clock.default('09:00'),
    /** Hides even the numbers, for a screen that others can see. */
    neutral: z.boolean().default(false),
    language: z.enum(notificationLanguages).default('en'),
    timezone: timeZone.default('UTC'),
  })
  .strict();
export type NotificationSettings = z.infer<typeof notificationSettings>;

export interface UpcomingInterview {
  id: string;
  applicationId: string;
  scheduledAt: Date;
}
export interface Due {
  questions: number;
  applications: number;
  interviews: readonly UpcomingInterview[];
}
export interface Notification {
  /** Sent once per key. The summary has one key and is limited by time instead. */
  key: string;
  body: string;
  /** Path in the web app that a click opens. */
  path: string;
}
export const summaryKey = 'summary';
/** How long before an interview its reminder comes. */
export const interviewMinutes = 60;

const texts = {
  en: {
    questions: (count: number) => `Questions to study: ${count}.`,
    applications: (count: number) => `Applications waiting for you: ${count}.`,
    interview: (minutes: number) => `Your interview starts in ${minutes} min.`,
    neutral: 'There is something to do today.',
    neutralSoon: (minutes: number) => `Your next event starts in ${minutes} min.`,
    test: 'Notifications work.',
  },
  ru: {
    questions: (count: number) => `Вопросов на сегодня: ${count}.`,
    applications: (count: number) => `Откликов ждут действия: ${count}.`,
    interview: (minutes: number) => `Собеседование через ${minutes} мин.`,
    neutral: 'На сегодня есть дела.',
    neutralSoon: (minutes: number) => `Следующее событие через ${minutes} мин.`,
    test: 'Уведомления работают.',
  },
  uk: {
    questions: (count: number) => `Питань на сьогодні: ${count}.`,
    applications: (count: number) => `Відгуків чекають дії: ${count}.`,
    interview: (minutes: number) => `Співбесіда через ${minutes} хв.`,
    neutral: 'На сьогодні є справи.',
    neutralSoon: (minutes: number) => `Наступна подія через ${minutes} хв.`,
    test: 'Сповіщення працюють.',
  },
};
export const testText = (language: NotificationSettings['language']) => texts[language].test;

/** Compares wall clock times, so days with a clock change need no special case. */
export function isQuiet(
  {
    quietFrom,
    quietTo,
    timezone,
  }: Pick<NotificationSettings, 'quietFrom' | 'quietTo' | 'timezone'>,
  now: Date,
) {
  if (quietFrom === quietTo) return false;
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return quietFrom < quietTo
    ? time >= quietFrom && time < quietTo
    : time >= quietFrom || time < quietTo;
}
/**
 * What to show now. `sent` holds the keys of interviews that were announced and the time of the
 * last summary. An interview is announced in quiet hours too, because it cannot wait.
 */
export function notificationsFor(
  settings: NotificationSettings,
  due: Due,
  sent: ReadonlyMap<string, Date>,
  now: Date,
): Notification[] {
  if (!settings.enabled) return [];
  const text = texts[settings.language];
  const found: Notification[] = [];
  for (const { id, applicationId, scheduledAt } of due.interviews) {
    const minutes = Math.ceil((scheduledAt.getTime() - now.getTime()) / 60000);
    const key = `interview:${id}:${scheduledAt.toISOString()}`;
    if (minutes < 1 || minutes > interviewMinutes || sent.has(key)) continue;
    found.push({
      key,
      body: settings.neutral ? text.neutralSoon(minutes) : text.interview(minutes),
      path: `/applications/${applicationId}`,
    });
  }
  const last = sent.get(summaryKey);
  const waited = !last || now.getTime() - last.getTime() >= settings.everyMinutes * 60000;
  if ((due.questions || due.applications) && waited && !isQuiet(settings, now))
    found.push({
      key: summaryKey,
      body: settings.neutral
        ? text.neutral
        : [
            due.questions && text.questions(due.questions),
            due.applications && text.applications(due.applications),
          ]
            .filter(Boolean)
            .join(' '),
      path: due.questions ? '/preparation/session' : '/today',
    });
  return found;
}
