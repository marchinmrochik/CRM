import type { Grade, Level } from './preparation';

export interface Brief {
  version: number;
  link: string;
  requirements: string[];
  exampleIds: string[];
  /** Null until the owner saves the page for the first time. */
  questions: string[] | null;
  notes: string;
  examples: { id: string; title: string; text: string }[];
  topics: {
    technologyId: string;
    questions: number;
    learned: number;
    weak: { questionId: string; text: string }[];
  }[];
}
export interface AskedReview {
  topic: string | null;
  keyPoints: string[];
  grade: Grade | null;
  comment: string | null;
  better: string | null;
}
export interface Asked {
  id: string;
  question: string;
  answer: string;
  questionId: string | null;
  known?: { questionId: string; wordings: string[]; same: boolean; room: boolean };
  review: AskedReview | null;
}
export interface Debrief {
  level: Level;
  summary: string | null;
  items: Asked[];
}
export const toLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
/** What usually follows an interview, by the present status. The owner decides. */
export const interviewOutcomes: Record<string, string[]> = {
  applied: ['interview', 'rejected'],
  responded: ['interview', 'rejected'],
  interview: ['offer', 'rejected'],
};
