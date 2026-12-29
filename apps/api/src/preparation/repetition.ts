import { DefaultScheduler, Rating } from 'ts-fsrs';

export const grades = ['forgot', 'hard', 'good', 'easy'] as const;
export type Grade = (typeof grades)[number];
export interface Memory {
  stability: number;
  difficulty: number;
}
/** Memory after an answer and the number of whole days until the next repetition, at least one. */
export type Review = (
  before: Memory | null,
  elapsedDays: number,
  grade: Grade,
) => Memory & { interval: number };

const ratings = {
  forgot: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
} as const;
const retention = 0.9;
// The plan counts in days, so it uses the model that was made for daily repetition.
const scheduler = DefaultScheduler({ version: 'FSRS-6', enableShortTerm: false });

export async function loadReview(): Promise<Review> {
  const { model } = await scheduler;
  return (before, elapsedDays, grade) => {
    const { stability, difficulty } = model.step({
      memoryState: before,
      rating: ratings[grade],
      elapsedDays,
    });
    const interval = model.nextInterval({ stability, difficulty }, retention);
    return { stability, difficulty, interval: Math.max(1, Math.round(interval)) };
  };
}
/** The wording after the one shown last time, so a question with several never repeats one. */
export const nextWording = (wordings: string[], last: string | null) =>
  wordings[(wordings.indexOf(last ?? '') + 1) % wordings.length];
