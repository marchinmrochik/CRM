import { z } from 'zod';
import {
  languages,
  levels,
  maxKeyPoints,
  maxWordings,
  normalized,
} from '../../preparation/preparation.domain';
import { InvalidAnswer } from '../errors';
import { defineAiTask } from '../task';

/** Questions asked for in one request. A small batch loses little when it fails. */
export const batchSize = 5;
const languageNames = { en: 'English', ru: 'Russian', uk: 'Ukrainian' };
const output = z.strictObject({
  questions: z
    .array(
      z.strictObject({
        subtopic: z.string().max(200),
        wordings: z.array(z.string().max(1000)).max(20),
        keyPoints: z.array(z.string().max(500)).max(50),
      }),
    )
    .max(50),
});
export type GeneratedQuestion = z.infer<typeof output>['questions'][number];

export const questionsGenerate = defineAiTask({
  id: 'questions.generate',
  input: z.object({
    technologyId: z.uuid(),
    topic: z.string().min(1).max(100),
    level: z.enum(levels),
    language: z.enum(languages),
    count: z.number().int().min(1).max(batchSize),
    /** Subtopics of the questions that this job has already prepared. */
    covered: z.array(z.string()),
    /** One shortened wording of every known question of the topic. */
    existing: z.array(z.string()),
  }),
  output,
  prompt: ({ topic, level, language, count, covered, existing }) => ({
    instructions:
      'Prepare job interview questions about the topic for a candidate of the given level. Return exactly as many questions as count says. Write everything in the given language, but keep technical terms the way specialists use them. First think which subtopics interviewers check at this level, then choose the important ones that coveredSubtopics lacks. Questions of one answer belong to different subtopics; name each subtopic in one to three words. Every question checks one idea, can be answered aloud in two minutes, and has an answer that does not depend on news or on the opinion of a company. Give two or three wordings that ask for the same thing in clearly different words, or one when there is no other natural wording. Give three to six key points of a good answer; each is one short, complete and checkable statement. Include only facts you are sure about. Do not repeat or reword any of existingQuestions.',
    data: {
      topic,
      level,
      language: languageNames[language],
      count,
      coveredSubtopics: covered,
      existingQuestions: existing,
    },
  }),
  limits: { seconds: 180, inputChars: 60000, outputTokens: 8000 },
  check({ questions }, { count, language }) {
    const usable = questions
      .map(clean)
      .filter(
        ({ wordings: [wording], keyPoints }) =>
          wording &&
          keyPoints.length &&
          /\p{Script=Cyrillic}/u.test(wording) === (language !== 'en'),
      )
      .slice(0, count);
    if (!usable.length)
      throw new InvalidAnswer(
        `Return questions in ${languageNames[language]}, each with a wording and key points.`,
      );
    if (usable.length > 2 && new Set(usable.map((item) => normalized(item.subtopic))).size === 1)
      throw new InvalidAnswer('All questions belong to one subtopic. Cover different subtopics.');
    return { questions: usable };
  },
});
function clean({ subtopic, wordings, keyPoints }: GeneratedQuestion): GeneratedQuestion {
  const lines = (items: string[], limit: number) =>
    [
      ...new Map(
        items
          .map((item) => item.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .map((item) => [normalized(item), item]),
      ).values(),
    ].slice(0, limit);
  return {
    subtopic: subtopic.trim(),
    wordings: lines(wordings, maxWordings),
    keyPoints: lines(keyPoints, maxKeyPoints),
  };
}
