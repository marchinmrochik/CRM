import { z } from 'zod';
import { maxAnswer } from '../../preparation/plan.domain';
import { levels } from '../../preparation/preparation.domain';
import { grades } from '../../preparation/repetition';
import { InvalidAnswer } from '../errors';
import { defineAiTask } from '../task';

/** Key points are named by their number in the question, counted from 1. */
const numbers = z.array(z.number().int()).max(50);

export const answerGrade = defineAiTask({
  id: 'answer.grade',
  input: z.object({
    question: z.string(),
    level: z.enum(levels),
    keyPoints: z.array(z.string()).min(1),
    answer: z.string().min(1).max(maxAnswer),
  }),
  output: z.strictObject({
    grade: z.enum(grades),
    covered: numbers,
    missed: numbers,
    advice: z.string().max(1000),
  }),
  prompt: ({ question, level, keyPoints, answer }) => ({
    instructions:
      'Compare the answer of a candidate with the key points of a good answer to an interview question. Judge the meaning, not the words or mistakes of language; the answer may be in another language. Put the number of every key point into exactly one list: covered when the answer clearly expresses it, otherwise missed. Grade: forgot when the main idea is missing or wrong; hard when only a part is right; good when the main points are right; easy when the answer is complete and exact. In advice give the one most useful improvement, or correct the most serious mistake, in one short sentence in the language of the question. Do not invent key points.',
    data: {
      question,
      level,
      keyPoints: keyPoints.map((text, index) => ({ number: index + 1, text })),
      answer,
    },
  }),
  limits: { seconds: 60, inputChars: 40000, outputTokens: 3000 },
  check({ grade, covered, missed, advice }, { keyPoints }) {
    const named = [...covered, ...missed];
    if (
      named.length !== keyPoints.length ||
      keyPoints.some((_, index) => !named.includes(index + 1))
    )
      throw new InvalidAnswer(
        `Put every number from 1 to ${keyPoints.length} into covered or missed exactly once.`,
      );
    if (!covered.length && (grade === 'good' || grade === 'easy'))
      throw new InvalidAnswer('An answer without any key point cannot be good or easy.');
    const ordered = (items: number[]) => items.toSorted((a, b) => a - b);
    return { grade, covered: ordered(covered), missed: ordered(missed), advice: advice.trim() };
  },
});
export type AnswerCheck = z.infer<typeof answerGrade.output>;
