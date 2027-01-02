export interface Run {
  id: string;
  kind: string;
  targetId: string | null;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  createdAt: string;
  updatedAt: string;
  nextAttemptAt: string;
  errorCode: string | null;
  errorReason: string | null;
  retryable: boolean;
  output?: { versionId?: string };
  attempts?: {
    id: string;
    number: number;
    status: string;
    startedAt: string;
    finishedAt: string | null;
    heartbeatAt: string;
    workerId: string;
    trigger: string;
    requestedBy: string;
    errorCode: string | null;
    errorReason: string | null;
  }[];
}
export interface OperationsSummary {
  states: { status: string; count: number }[];
  failedAttempts: number;
  recoveredRuns: number;
  errorCodes: { code: string | null; count: number }[];
}
export const operationTitles: Record<string, string> = {
  'backup.daily': 'Daily backup',
  'feed.check': 'Check of new vacancies',
  pdf_publish: 'PDF publication',
  'vacancy.parse': 'Vacancy extraction',
  'ai.check': 'Check of an AI connection',
  'english.review': 'Check of English',
  'interview.debrief': 'Review of a real interview',
  'letter.draft': 'Cover letter',
  'message.read': 'Letter of a company',
  'resume.tailor': 'Resume proposal',
  'resume.import': 'Resume import',
  'resume.analyze': 'Resume analysis',
  'questions.generate': 'Preparing questions',
  'notification.test': 'Test notification',
  'interview.turn': 'Interview question',
  'interview.report': 'Interview report',
  'answer.grade': 'Answer check',
  diagnostic: 'Test task',
};
