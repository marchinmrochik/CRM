import { z } from 'zod';
import { grades, type Memory, type Review } from './repetition';

/** A calendar day as the number of days since 1970-01-01. */
export type Day = number;
const dayLength = 86400000;
export const parseDay = (day: string): Day => Date.parse(`${day}T00:00:00Z`) / dayLength;
export const dayDate = (day: Day) => new Date(day * dayLength);
export const dayText = (day: Day) => dayDate(day).toISOString().slice(0, 10);
export const dateDay = (date: Date): Day => Math.floor(date.getTime() / dayLength);
/** The day that a clock in this time zone shows. */
export function today(now: Date, timezone: string): Day {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return parseDay(`${part('year')}-${part('month')}-${part('day')}`);
}

export const maxPlanDays = 730;
export const maxQuestions = 2000;
export const maxMinutes = 480;
const isTimezone = (value: string) => {
  try {
    return !!new Intl.DateTimeFormat('en', { timeZone: value });
  } catch {
    return false;
  }
};
export const planInput = z.strictObject({
  targetDate: z.iso.date(),
  minutesPerDay: z.number().int().min(5).max(maxMinutes),
  minutesPerQuestion: z.number().int().min(1).max(30),
  questions: z.number().int().min(1).max(maxQuestions),
  timezone: z.string().max(100).refine(isTimezone),
});
export type PlanInput = z.infer<typeof planInput>;
export const planChange = planInput.extend({
  /** 0 for the first plan. */
  version: z.number().int().nonnegative(),
});
export const pauseInput = z.strictObject({
  version: z.number().int().positive(),
  paused: z.boolean(),
});
export const maxAnswer = 10000;
const shownQuestion = {
  questionId: z.uuid(),
  /** The revision of the question that was on the screen. */
  version: z.number().int().positive(),
  /** How many times the question had been answered before. It lets one repetition count once. */
  repetition: z.number().int().nonnegative(),
  answer: z
    .string()
    .trim()
    .max(maxAnswer)
    .refine((value) => !value.includes('\0'))
    .default(''),
};
export const draftInput = z.strictObject(shownQuestion);
export const answerInput = z.strictObject({
  ...shownQuestion,
  grade: z.enum(grades),
  /** The AI check that was on the screen when the owner chose the grade. */
  checkId: z.uuid().nullable().default(null),
});

export interface Plan {
  start: Day;
  /** The day of the interview. Studying ends the day before. */
  target: Day;
  minutesPerDay: number;
  minutesPerQuestion: number;
  /** How many questions the owner wants to learn, whether they are already written or not. */
  questions: number;
}
/** What is known about a question that was answered at least once. */
export interface Card extends Memory {
  introduced: Day;
  last: Day;
  /** When memory needs the next repetition, regardless of the plan. */
  due: Day;
}
/** New questions fill the first 80 percent of the period, the rest is for repetition. */
export function phases({ start, target }: Pick<Plan, 'start' | 'target'>) {
  const days = target - start;
  const newDays = Math.max(1, Math.floor(days * 0.8));
  return { newDays, repetitionDays: days - newDays, repetitionStart: start + newDays };
}
/** How many questions fit into one day. */
export const dailyLimit = ({ minutesPerDay, minutesPerQuestion }: Plan) =>
  Math.max(1, Math.floor(minutesPerDay / minutesPerQuestion));

/**
 * The day of the next repetition within the plan. Every question returns in the last part of the
 * period, even when memory could wait longer. `index` spreads these repetitions evenly.
 */
export function dueDay(plan: Plan, card: Card, index: number): Day {
  const { repetitionDays, repetitionStart } = phases(plan);
  return repetitionDays && card.last < repetitionStart
    ? Math.min(card.due, repetitionStart + (index % repetitionDays))
    : card.due;
}
const introducedOn = (cards: readonly Card[], day: Day) =>
  cards.filter((card) => card.introduced === day).length;
/**
 * New questions planned for a day. A missed day is spread over the days that are left. What is still
 * new in the last part of the period comes as soon as repetitions leave room for it.
 */
function newQuota(plan: Plan, cards: readonly Card[], day: Day) {
  const unseen = Math.max(0, plan.questions - cards.length);
  const daysLeft = phases(plan).repetitionStart - day;
  if (daysLeft <= 0) return unseen;
  const introducedToday = introducedOn(cards, day);
  return Math.max(0, Math.ceil((unseen + introducedToday) / daysLeft) - introducedToday);
}
/**
 * What is left for a day: repetitions first, the most overdue and the weakest ones at the front,
 * then new questions. While new questions are planned, up to half of the day is kept for them, so
 * forgotten answers cannot push them out. What does not fit into the minutes is postponed.
 */
export function workFor<T extends Card>(
  plan: Plan,
  cards: readonly T[],
  day: Day,
  { answered, available }: { answered: number; available: number },
) {
  const due = cards
    .map((card, index) => ({ card, due: dueDay(plan, card, index) }))
    .filter((item) => item.due <= day)
    .sort((a, b) => a.due - b.due || a.card.stability - b.card.stability)
    .map((item) => item.card);
  const quota = Math.min(newQuota(plan, cards, day), available);
  const limit = dailyLimit(plan);
  const room = Math.max(0, limit - answered);
  const kept =
    day < phases(plan).repetitionStart
      ? Math.min(quota, room, Math.max(0, Math.ceil(limit / 2) - introducedOn(cards, day)))
      : 0;
  const reviews = due.slice(0, room - kept);
  const fresh = Math.min(quota, room - reviews.length);
  return {
    reviews,
    fresh,
    postponed: { reviews: due.length - reviews.length, fresh: quota - fresh },
  };
}

/** Whether the rest of the plan can be done if every answer is good and no day is missed. */
export function fits(
  plan: Plan,
  cards: readonly Card[],
  from: Day,
  answered: number,
  review: Review,
) {
  const state = cards.map((card) => ({ ...card }));
  for (let day = from; day < plan.target; day++) {
    const { reviews, fresh } = workFor(plan, state, day, {
      answered: day === from ? answered : 0,
      available: Infinity,
    });
    for (const card of reviews) {
      const { interval, ...memory } = review(card, day - card.last, 'good');
      Object.assign(card, memory, { last: day, due: day + interval });
    }
    for (let count = 0; count < fresh; count++) {
      const { interval, ...memory } = review(null, 0, 'good');
      state.push({ ...memory, introduced: day, last: day, due: day + interval });
    }
  }
  return (
    state.length >= plan.questions &&
    state.every((card, index) => dueDay(plan, card, index) >= plan.target)
  );
}
/** The first number of a range that passes, when all the numbers after it pass too. */
function firstPassing(from: number, to: number, passes: (value: number) => boolean) {
  if (from > to || !passes(to)) return null;
  while (from < to) {
    const middle = Math.floor((from + to) / 2);
    if (passes(middle)) to = middle;
    else from = middle + 1;
  }
  return to;
}
/** Three ways to make a plan possible. A way that does not help is null. */
export function offers(
  plan: Plan,
  cards: readonly Card[],
  from: Day,
  answered: number,
  review: Review,
) {
  const works = (change: Partial<Plan>) =>
    fits({ ...plan, ...change }, cards, from, answered, review);
  const least = Math.max(1, cards.length);
  const fewer = firstPassing(1, plan.questions - least, (less) =>
    works({ questions: plan.questions - less }),
  );
  const step = 5;
  const steps = firstPassing(
    Math.floor(plan.minutesPerDay / step) + 1,
    maxMinutes / step,
    (count) => works({ minutesPerDay: count * step }),
  );
  const target = firstPassing(plan.target + 1, from + maxPlanDays, (day) => works({ target: day }));
  return {
    questions: fewer && plan.questions - fewer,
    minutesPerDay: steps && steps * step,
    targetDate: target && dayText(target),
  };
}
/** The numbers that describe a plan to the owner. */
export function describe(
  plan: Plan,
  cards: readonly Card[],
  day: Day,
  answered: number,
  review: Review,
) {
  const { repetitionStart, repetitionDays } = phases(plan);
  const possible = fits(plan, cards, day, answered, review);
  return {
    daysLeft: plan.target - day,
    phase: day < repetitionStart ? ('new' as const) : ('repetition' as const),
    lastNewDay: dayText(repetitionStart - 1),
    repetitionDays,
    /** With today's answers included, so the number does not change during the day. */
    newPerDay: newQuota(plan, cards, day) + cards.filter((card) => card.introduced === day).length,
    fits: possible,
    offers: possible ? null : offers(plan, cards, day, answered, review),
  };
}
/** Orders new questions so that topics take turns. Topics with fewer learned questions go first. */
export function takeTurns<T extends { technologyId: string }>(
  questions: readonly T[],
  learned: readonly { technologyId: string }[],
): T[] {
  const turns = new Map<string, number>();
  const turn = ({ technologyId }: { technologyId: string }) => {
    const next = turns.get(technologyId) ?? 0;
    turns.set(technologyId, next + 1);
    return next;
  };
  learned.forEach(turn);
  return questions
    .map((question) => ({ question, turn: turn(question) }))
    .sort((a, b) => a.turn - b.turn)
    .map((item) => item.question);
}
