import { letterDraft } from './letter-draft';
import { resumeTailor } from './resume-tailor';
import { resumeImport } from './resume-import';
import { vacancyParse } from './vacancy-parse';
import type { AiTask } from '../task';
import { answerGrade } from './answer-grade';
import { englishReview } from './english-review';
import { interviewDebrief } from './interview-debrief';
import { interviewReport } from './interview-report';
import { interviewTurn } from './interview-turn';
import { questionsGenerate } from './questions-generate';
import { resumeAnalysis } from './resume-analysis';

export const aiTasks = {
  'letter.draft': letterDraft,
  'resume.tailor': resumeTailor,
  'resume.import': resumeImport,
  'vacancy.parse': vacancyParse,
  'resume.analyze': resumeAnalysis,
  'questions.generate': questionsGenerate,
  'answer.grade': answerGrade,
  'interview.turn': interviewTurn,
  'interview.report': interviewReport,
  'english.review': englishReview,
  'interview.debrief': interviewDebrief,
} satisfies Record<string, AiTask>;
export type AiTaskId = keyof typeof aiTasks;
export const isAiTask = (kind: string): kind is AiTaskId => Object.hasOwn(aiTasks, kind);
