import { z } from 'zod';
import { createRedactor } from '../ai/redaction';
import { maxAnswer } from '../preparation/plan.domain';
import { languages } from '../preparation/preparation.domain';
import { grades } from '../preparation/repetition';
import type { ProfileContent } from '../resume.domain';

export const englishLevels = ['B1', 'B2', 'C1'] as const;
export type EnglishLevel = (typeof englishLevels)[number];
export const cardKinds = [
  'introduction',
  'experience',
  'recruiter',
  'behavioural',
  'vocabulary',
  'mistake',
  'own',
] as const;
export type CardKind = (typeof cardKinds)[number];
/** A mistake counts as repeated when its kind came up in earlier checks. */
export const mistakeKinds = [
  'article',
  'tense',
  'agreement',
  'plural',
  'preposition',
  'word_order',
  'word_choice',
  'word_form',
  'missing_word',
  'other',
] as const;
export interface Scenario {
  key: string;
  kind: CardKind;
  /** The lowest level it fits, or null when it fits every level. */
  level: EnglishLevel | null;
  prompt: string;
  /** What a good answer mentions. */
  points: string[];
}

export const englishSettings = z.object({ level: z.enum(englishLevels).default('B2') }).strict();
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\0'));
const timezone = z
  .string()
  .max(100)
  .refine((value) => {
    try {
      return !!new Intl.DateTimeFormat('en', { timeZone: value });
    } catch {
      return false;
    }
  });
const shown = { key: z.string().min(1).max(80), repetition: z.number().int().nonnegative() };
export const explanation = z.strictObject({ explainIn: z.enum(languages) });
export const listInput = z.strictObject({ timezone });
export const cardInput = z.strictObject({
  prompt: text(1000).refine(Boolean),
  points: z.array(text(500).refine(Boolean)).max(10).default([]),
});
export const checkInput = z.strictObject({
  ...shown,
  answer: text(maxAnswer).refine(Boolean),
  explainIn: z.enum(languages),
});
export const gradeInput = z.strictObject({ ...shown, grade: z.enum(grades), timezone });
export const mistakesInput = z.strictObject({
  runId: z.uuid(),
  /** Places in the list of the review, counted from 1. */
  chosen: z.array(z.number().int().positive()).min(1).max(20),
});

const maxPoints = 6;
const cut = (value: string) => (value.length > 300 ? value.slice(0, 299).trimEnd() + '…' : value);
const lines = (value: string) =>
  value
    .split('\n')
    .map((line) => cut(line.replace(/^[\s•*–-]+/, '').trim()))
    .filter(Boolean);
/**
 * Scenarios about the owner. They use approved facts only and never the contacts. They are made
 * again each time, so a changed or removed fact changes or removes its scenario.
 */
export function personalScenarios(profile: ProfileContent | null): Scenario[] {
  const facts = profile?.facts.filter((fact) => fact.approved) ?? [];
  const jobs = facts.filter((fact) => fact.kind === 'experience');
  const place = (company?: string) => (company ? ` at ${company}` : '');
  const current = jobs.find((fact) => fact.job?.current) ?? jobs[0];
  const skills = facts.filter((fact) => fact.kind === 'skill').slice(0, 3);
  const scenarios: Scenario[] = [
    {
      key: 'personal.introduction',
      kind: 'introduction',
      level: null,
      prompt: 'Tell me about yourself.',
      points: [
        ...(profile?.headline ? [profile.headline] : []),
        ...(current
          ? [`Now or most recently: ${current.title}${place(current.job?.company)}`]
          : []),
        ...skills.map((fact) => cut(`${fact.title}: ${fact.text}`)),
        ...(facts.length ? [] : ['Your role and years of experience', 'What you do best']),
        'One result you are proud of',
        'What role you are looking for and why',
      ],
    },
    ...jobs.map((fact): Scenario => ({
      key: `experience.${fact.id}`,
      kind: 'experience',
      level: null,
      prompt: `Tell me about your work as ${fact.title}${place(fact.job?.company)}. What were your main results?`,
      points: lines(fact.job?.bullets.map((bullet) => bullet.text).join('\n') ?? fact.text),
    })),
    ...facts
      .filter((fact) => fact.kind === 'project' || fact.kind === 'achievement')
      .map((fact): Scenario => ({
        key: `experience.${fact.id}`,
        kind: 'experience',
        level: null,
        prompt:
          fact.kind === 'project'
            ? `Tell me about the project “${fact.title}”. What was your part in it?`
            : `How did you achieve this: “${fact.title}”?`,
        points: lines(fact.text),
      })),
  ];
  const { hide } = createRedactor(profile ?? {}, '');
  return scenarios.map((scenario) => {
    const { prompt, points } = hide({
      prompt: scenario.prompt,
      points: scenario.points.slice(0, maxPoints),
    });
    const clean = (value: string) => value.replace(/\[contact-\d+\]/g, '…');
    return { ...scenario, prompt: clean(prompt), points: points.map(clean) };
  });
}
export const fitsLevel = ({ level }: Scenario, chosen: EnglishLevel) =>
  !level || englishLevels.indexOf(level) <= englishLevels.indexOf(chosen);
