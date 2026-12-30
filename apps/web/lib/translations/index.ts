import { ai } from './ai';
import { applications } from './applications';
import { common } from './common';
import { demo } from './demo';
import { english } from './english';
import { interviewHelp } from './interview-help';
import { preparation } from './preparation';
import { resume } from './resume';
import { settings } from './settings';
import { statusLabels } from './statuses';
import { today } from './today';
import { voice } from './voice';

export type Locale = 'en' | 'ru' | 'uk';

// English source strings are stable UI keys; candidate-authored content is never translated.
// A text used by several sections belongs to "common".
export const sections = {
  common,
  today,
  applications,
  resume,
  preparation,
  english,
  interviewHelp,
  settings,
  voice,
  ai,
  demo,
};
export const messages = Object.values(sections).flat();

const dictionaries = {
  en: new Map(messages.map(([en]) => [en, en])),
  ru: new Map(messages.map(([en, ru]) => [en, ru])),
  uk: new Map(messages.map(([en, , uk]) => [en, uk])),
};
export function translate(
  locale: Locale,
  key: string,
  values: Record<string, string | number> = {},
) {
  const text = dictionaries[locale].get(key) ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}

export function statusLabel(locale: Locale, value: string) {
  return (
    statusLabels[value]?.[{ en: 0, ru: 1, uk: 2 }[locale]] ??
    value.replaceAll('_', ' ').replace(/^./, (s) => s.toUpperCase())
  );
}
export function formatDate(locale: Locale, value?: string) {
  return value
    ? new Intl.DateTimeFormat({ en: 'en-GB', ru: 'ru-RU', uk: 'uk-UA' }[locale], {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : '—';
}
/** A calendar day such as 2027-01-31. It is the same day in every time zone. */
export function formatDay(locale: Locale, day: string) {
  return new Intl.DateTimeFormat({ en: 'en-GB', ru: 'ru-RU', uk: 'uk-UA' }[locale], {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}
export function eventLabel(
  locale: Locale,
  event: { type?: string; label: string; metadata?: Record<string, unknown> },
) {
  const t = (key: string, values?: Record<string, string>) => translate(locale, key, values);
  const milestone = event.label.match(/^Milestone: (\w+)$/);
  if (milestone)
    return t(
      (
        {
          recruiter_response: 'Recruiter response',
          human_interaction: 'Human interaction',
          interview: 'Interview attended',
          final_interview: 'Final interview attended',
          offer: 'Offer received',
        } as Record<string, string>
      )[milestone[1]] ?? milestone[1],
    );
  const transition = event.label.match(/^(\w+) → (\w+)$/);
  if (transition)
    return `${statusLabel(locale, transition[1])} → ${statusLabel(locale, transition[2])}`;
  if (event.label.startsWith('Next action: '))
    return t('Next action: {title}', { title: event.label.slice(13) });
  const interview = event.label.match(/^(\w+) interview scheduled$/);
  if (interview)
    return t('{type} interview scheduled', { type: statusLabel(locale, interview[1]) });
  const outcome = event.label.match(/^Interview (completed|cancelled)$/);
  if (outcome) return t('Interview {status}', { status: statusLabel(locale, outcome[1]) });
  return t(event.label);
}
