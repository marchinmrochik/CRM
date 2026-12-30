import { letterDraft } from './letter-draft';
import { resumeTailor } from './resume-tailor';
import { resumeImport } from './resume-import';
import { vacancyParse } from './vacancy-parse';
import type { AiTask } from '../task';
import { resumeAnalysis } from './resume-analysis';

export const aiTasks = {
  'letter.draft': letterDraft,
  'resume.tailor': resumeTailor,
  'resume.import': resumeImport,
  'vacancy.parse': vacancyParse,
  'resume.analyze': resumeAnalysis,
} satisfies Record<string, AiTask>;
export type AiTaskId = keyof typeof aiTasks;
export const isAiTask = (kind: string): kind is AiTaskId => Object.hasOwn(aiTasks, kind);
