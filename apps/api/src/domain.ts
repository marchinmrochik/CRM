import { z } from 'zod';
import { interviewTime } from './record-changes';

export const statuses = [
  'draft',
  'applied',
  'responded',
  'interview',
  'offer',
  'accepted',
  'rejected',
  'no_response',
  'withdrawn',
] as const;
/** Ways to reach a company. Their results differ much more than the results of resumes. */
export const channels = [
  'job_site',
  'company_site',
  'recruiter',
  'referral',
  'direct',
  'other',
] as const;
export const terminal = new Set<string>(['accepted', 'rejected', 'no_response', 'withdrawn']);
export const companyInput = z.object({
  name: z.string().trim().min(1).max(200),
  website: z.union([z.url().startsWith('https://'), z.literal('')]).optional(),
});
export const vacancyInput = z.object({
  companyId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(60000),
  url: z.union([z.url().refine((s) => /^https?:\/\//.test(s)), z.literal('')]).optional(),
  source: z.string().trim().min(1).max(100).default('Manual'),
  location: z.string().trim().max(5000).default('Unknown'),
  workMode: z.enum(['unknown', 'remote', 'hybrid', 'office']).default('remote'),
  eligibility: z.enum(['unknown', 'eligible', 'ineligible']).default('unknown'),
});
export const transitionInput = z.object({
  status: z.enum(statuses),
  revision: z.number().int().nonnegative(),
  occurredAt: z.iso.datetime().optional(),
  submittedAt: z.iso.datetime().optional(),
  resumeId: z.uuid().optional(),
  noResume: z.boolean().default(false),
  /** The date is usually known together with the invitation. */
  interview: interviewTime.optional(),
  correct: z.boolean().default(false),
  reopen: z.boolean().default(false),
});
export function transitionProblem(
  current: string,
  next: string,
  submitted: boolean,
  reopen: boolean,
): string | null {
  if (current === next) return 'Application already has this status.';
  if (terminal.has(current) && !reopen) return 'Confirm reopening a completed application.';
  if (submitted && next === 'draft') return 'A submitted application cannot return to draft.';
  if (!submitted && !['applied', 'withdrawn'].includes(next))
    return 'Record submission before advancing the application.';
  if (next === 'accepted' && current !== 'offer') return 'Record an offer before accepting it.';
  return null;
}
/** What the menu of statuses offers. A closed application also asks to confirm the reopening. */
export const statusOptions = (application: { status: string; submittedAt: Date | null }) => ({
  nextStatuses: statuses.filter(
    (next) => !transitionProblem(application.status, next, !!application.submittedAt, true),
  ),
  closed: terminal.has(application.status),
});
