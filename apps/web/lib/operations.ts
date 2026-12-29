import type { Requirement } from './resume';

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
  output?: {
    versionId?: string;
    requirements?: Requirement[];
    suggestions?: { id: string; factId: string; before: string; after: string; reason: string }[];
  };
  decisions?: Record<string, { decision: string; at: string }>;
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
  pdf_publish: 'PDF publication',
  'resume.analyze': 'Resume analysis',
  diagnostic: 'Test task',
};
