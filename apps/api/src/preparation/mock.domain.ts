import { z } from 'zod';
import { languages, levels } from './preparation.domain';
import { maxAnswer } from './plan.domain';

export const mockInput = z.strictObject({
  mode: z.enum(['ai', 'bank']),
  /** Saved vacancy that the interview is about, or null for chosen topics only. */
  vacancyId: z.uuid().nullable().default(null),
  technologyIds: z
    .array(z.uuid())
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length),
  level: z.enum(levels),
  language: z.enum(languages),
  questions: z.number().int().min(3).max(20),
  minutes: z.number().int().min(5).max(120),
  /** Only an interview in English can have it. */
  reviewEnglish: z.boolean().default(false),
});
export const mockAnswer = z.strictObject({
  position: z.number().int().positive(),
  answer: z
    .string()
    .trim()
    .max(maxAnswer)
    .refine((value) => !value.includes('\0')),
});
export const mockNext = z.strictObject({ mode: z.enum(['ai', 'bank']) });
export const mockQuestions = z.strictObject({
  positions: z.array(z.number().int().positive()).min(1).max(20),
});
export const topicsSchema = z.array(
  z.object({ technologyId: z.string().nullable(), name: z.string() }),
);
export type MockTopic = z.infer<typeof topicsSchema>[number];

/** Follow-ups in a row about one answer. */
export const maxFollowUps = 2;
/** A longer silence means that the owner left, so it does not use up the time. */
const longestAnswer = 15 * 60;

/** Seconds that one answer adds to the time of the interview. */
export const answerSeconds = (askedAt: Date, resumedAt: Date, now: Date) =>
  Math.min(
    longestAnswer,
    Math.max(
      0,
      Math.round((now.getTime() - Math.max(askedAt.getTime(), resumedAt.getTime())) / 1000),
    ),
  );
/** The limits belong to the code: AI cannot make an interview longer. */
export const isOver = (
  interview: { questionLimit: number; minutes: number; spentSeconds: number },
  turns: number,
) => turns >= interview.questionLimit || interview.spentSeconds >= interview.minutes * 60;
/** Whether one more question about the last answer is allowed. */
export function mayFollowUp(turns: readonly { followUp: boolean }[]) {
  const last = turns.slice(-maxFollowUps);
  return turns.length > 0 && !(last.length === maxFollowUps && last.every((turn) => turn.followUp));
}
/** Topics without a question come first, then all of them again. */
export function openTopics(topics: readonly MockTopic[], turns: readonly { topic: string }[]) {
  const asked = new Set(turns.map((turn) => turn.topic));
  const open = topics.filter((topic) => !asked.has(topic.name));
  return open.length ? open : topics;
}
