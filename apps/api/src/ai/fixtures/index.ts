import { letterDraftFixture } from './letter-draft';
import { resumeTailorFixture } from './resume-tailor';
import { resumeImportFixture } from './resume-import';
import { vacancyParseFixture } from './vacancy-parse';
import type { AiTaskId } from '../tasks';
import { resumeAnalysisFixture } from './resume-analysis';

/** One valid prepared answer per task, built from the data that the provider receives. */
export const fixtures: Record<AiTaskId, (data: Record<string, unknown>) => unknown> = {
  'letter.draft': letterDraftFixture,
  'resume.tailor': resumeTailorFixture,
  'resume.import': resumeImportFixture,
  'vacancy.parse': vacancyParseFixture,
  'resume.analyze': resumeAnalysisFixture,
};
