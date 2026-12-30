import { letterDraftFixture } from './letter-draft';
import { resumeTailorFixture } from './resume-tailor';
import { resumeImportFixture } from './resume-import';
import { vacancyParseFixture } from './vacancy-parse';
import type { AiTaskId } from '../tasks';
import { answerGradeFixture } from './answer-grade';
import { englishReviewFixture } from './english-review';
import { interviewDebriefFixture } from './interview-debrief';
import { interviewReportFixture } from './interview-report';
import { interviewTurnFixture } from './interview-turn';
import { questionsGenerateFixture } from './questions-generate';
import { resumeAnalysisFixture } from './resume-analysis';

/** One valid prepared answer per task, built from the data that the provider receives. */
export const fixtures: Record<AiTaskId, (data: Record<string, unknown>) => unknown> = {
  'letter.draft': letterDraftFixture,
  'resume.tailor': resumeTailorFixture,
  'resume.import': resumeImportFixture,
  'vacancy.parse': vacancyParseFixture,
  'resume.analyze': resumeAnalysisFixture,
  'questions.generate': questionsGenerateFixture,
  'answer.grade': answerGradeFixture,
  'interview.turn': interviewTurnFixture,
  'interview.report': interviewReportFixture,
  'english.review': englishReviewFixture,
  'interview.debrief': interviewDebriefFixture,
};
