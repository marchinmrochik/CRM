import type { AiTask } from '../task';
import { resumeAnalysis } from './resume-analysis';

export const aiTasks = {
  'resume.analyze': resumeAnalysis,
} satisfies Record<string, AiTask>;
export type AiTaskId = keyof typeof aiTasks;
export const isAiTask = (kind: string): kind is AiTaskId => Object.hasOwn(aiTasks, kind);
