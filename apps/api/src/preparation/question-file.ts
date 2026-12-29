import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { normalized, questionFields, type QuestionInput } from './preparation.domain';

export const maxFileBytes = 5 * 1024 * 1024;
export const maxFileRecords = 2000;
const format = 'jobhunt-questions';
const formatVersion = 1;

const recordInput = z.strictObject({ technology: z.string().trim(), ...questionFields });
/** What is wrong with a field. The interface translates these texts. */
const problemTexts: Record<string, string> = {
  technology: 'Use a technology key from the list on this page.',
  level: 'Use junior, middle or senior.',
  language: 'Use en, ru or uk.',
  state: 'Use draft or approved.',
  wordings: 'Give one to three different wordings, up to 1000 characters each.',
  keyPoints: 'Give one to twelve key points, up to 500 characters each.',
  sourceUrl: 'Use a complete link that starts with http:// or https://.',
};
export interface RecordProblem {
  field: string;
  message: string;
}
export interface CheckedRecord {
  /** Place in the file, counted from 1. */
  number: number;
  status: 'new' | 'duplicate' | 'invalid';
  wording: string | null;
  problems: RecordProblem[];
  question: QuestionInput | null;
}
export interface FileQuestion {
  technology: string;
  level: string;
  language: string;
  state: string;
  wordings: string[];
  keyPoints: string[];
  sourceUrl: string | null;
}
export const questionFile = (questions: FileQuestion[]) => ({
  format,
  version: formatVersion,
  questions,
});
export const templateFile = questionFile([
  {
    technology: 'react',
    level: 'middle',
    language: 'en',
    state: 'draft',
    wordings: [
      'When does a React component render again?',
      'What makes React call a component function once more?',
    ],
    keyPoints: [
      'Its state changes',
      'Its parent renders again',
      'A context that it reads gets a new value',
    ],
    sourceUrl: 'https://react.dev/learn/render-and-commit',
  },
  {
    technology: 'databases',
    level: 'junior',
    language: 'en',
    state: 'draft',
    wordings: ['What is an index for, and what does it cost?'],
    keyPoints: ['Finds rows without reading the whole table', 'Slows down writes and takes space'],
    sourceUrl: null,
  },
]);
/** Reads the list of records. A problem with the file itself stops the import. */
export function readQuestionFile(buffer: Buffer): unknown[] {
  let content: unknown;
  try {
    content = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
  } catch {
    throw new BadRequestException('This file is not valid JSON in UTF-8.');
  }
  const file = z
    .object({ format: z.literal(format), version: z.number(), questions: z.array(z.unknown()) })
    .safeParse(content);
  if (!file.success)
    throw new BadRequestException(
      'This is not a question file. Download the template to see the format.',
    );
  const { version, questions } = file.data;
  if (version !== formatVersion)
    throw new BadRequestException('This version of the question file is not supported.');
  if (!questions.length) throw new BadRequestException('The file contains no questions.');
  if (questions.length > maxFileRecords)
    throw new BadRequestException('The file has more than 2000 questions. Split it into parts.');
  return questions;
}
export const wordingKey = (
  question: Pick<QuestionInput, 'technologyId' | 'language'>,
  wording: string,
) => `${question.technologyId} ${question.language} ${normalized(wording)}`;

/** Checks every record. `technologies` maps keys to ids, `saved` holds the wordings in the bank. */
export function checkRecords(
  records: unknown[],
  technologies: ReadonlyMap<string, string>,
  saved: ReadonlySet<string>,
): CheckedRecord[] {
  const seen = new Set<string>();
  return records.map((record, index) => {
    const { data, problems } = checkRecord(record, technologies);
    const checked = { number: index + 1, wording: firstWording(record), problems };
    if (!data) return { ...checked, status: 'invalid', question: null };
    const { technology, ...fields } = data;
    const question = { technologyId: technologies.get(technology)!, ...fields };
    const keys = question.wordings.map((wording) => wordingKey(question, wording));
    const problem = keys.some((key) => saved.has(key))
      ? 'This question is already saved.'
      : keys.some((key) => seen.has(key)) && 'The same question is already in this file.';
    if (problem)
      return {
        ...checked,
        status: 'duplicate',
        problems: [{ field: 'wordings', message: problem }],
        question,
      };
    for (const key of keys) seen.add(key);
    return { ...checked, status: 'new', question };
  });
}
function checkRecord(record: unknown, technologies: ReadonlyMap<string, string>) {
  const result = recordInput.safeParse(record);
  const problems = new Map<string, string>();
  for (const issue of result.error?.issues ?? []) {
    if (issue.code === 'unrecognized_keys')
      for (const key of issue.keys.slice(0, 5))
        problems.set(key.slice(0, 100), 'This field is not part of the format.');
    else {
      const field = String(issue.path[0] ?? '');
      problems.set(field, problemTexts[field] ?? 'Each question must be an object in braces.');
    }
  }
  const technology = (record as { technology?: unknown } | null)?.technology;
  if (typeof technology === 'string' && !technologies.has(technology.trim()))
    problems.set('technology', problemTexts.technology);
  return {
    data: result.success && !problems.size ? result.data : null,
    problems: [...problems].map(([field, message]) => ({ field, message })),
  };
}
/** Helps to find the record in the file, also when the record is invalid. */
function firstWording(record: unknown) {
  const wordings = (record as { wordings?: unknown } | null)?.wordings;
  const first = Array.isArray(wordings) ? (wordings[0] as unknown) : wordings;
  return typeof first === 'string' && first.trim() ? first.trim().slice(0, 200) : null;
}
