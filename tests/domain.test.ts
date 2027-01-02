import { describe, expect, it } from 'vitest';
import {
  transitionProblem,
  vacancyInput,
  transitionInput,
  statuses,
  statusOptions,
  terminal,
} from '../apps/api/src/domain';
import { quickInput } from '../apps/api/src/quick-entry';
describe('Application lifecycle', () => {
  it.each(statuses)('rejects an unchanged %s status', (status) =>
    expect(transitionProblem(status, status, status !== 'draft', false)).toBeTruthy(),
  );
  it.each([...terminal])('requires reopening %s before any change', (status) => {
    expect(transitionProblem(status, 'responded', true, false)).toBeTruthy();
    expect(transitionProblem(status, 'responded', true, true)).toBeNull();
  });
  it.each(['responded', 'interview', 'offer', 'accepted', 'rejected', 'no_response'])(
    'rejects unsubmitted advancement to %s',
    (status) => expect(transitionProblem('draft', status, false, false)).toBeTruthy(),
  );
  it.each(['applied', 'withdrawn'])('allows the initial %s transition', (status) =>
    expect(transitionProblem('draft', status, false, false)).toBeNull(),
  );
  it('allows acceptance of a recorded offer', () =>
    expect(transitionProblem('offer', 'accepted', true, false)).toBeNull());
  it('bounds company names and revision input', () => {
    const { company } = vacancyInput.shape;
    expect(company.safeParse(' '.repeat(4)).success).toBe(false);
    expect(company.safeParse('x'.repeat(201)).success).toBe(false);
    expect(transitionInput.safeParse({ status: 'applied', revision: -1 }).success).toBe(false);
    expect(transitionInput.safeParse({ status: 'unknown', revision: 0 }).success).toBe(false);
    expect(
      transitionInput.safeParse({ status: 'applied', revision: 0, submittedAt: 'yesterday' })
        .success,
    ).toBe(false);
  });
  it('requires a recorded submission before interview progress', () =>
    expect(transitionProblem('draft', 'responded', false, false)).toBeTruthy());
  it('does not erase a submitted application by returning to draft', () =>
    expect(transitionProblem('applied', 'draft', true, false)).toBeTruthy());
  it('requires confirmation when reopening a rejected application', () => {
    expect(transitionProblem('rejected', 'responded', true, false)).toBeTruthy();
    expect(transitionProblem('rejected', 'responded', true, true)).toBeNull();
  });
  it('requires an offer before acceptance', () =>
    expect(transitionProblem('responded', 'accepted', true, false)).toBeTruthy());
  it('preserves unknown eligibility and blocks unsafe source links', () => {
    const data = { company: 'Fixture', title: 'Senior React', description: 'Remote role' };
    expect(quickInput.parse(data).eligibility).toBe('unknown');
    expect(quickInput.safeParse({ ...data, url: 'javascript:alert(1)' }).success).toBe(false);
  });
});

it('offers only the statuses that are possible now', () => {
  const options = (status: string, submittedAt: Date | null = new Date()) =>
    statusOptions({ status, submittedAt });
  expect(options('draft', null)).toEqual({ nextStatuses: ['applied', 'withdrawn'], closed: false });
  expect(options('applied').nextStatuses).not.toContain('accepted');
  expect(options('offer').nextStatuses).toContain('accepted');
  expect(options('rejected')).toMatchObject({ closed: true });
  for (const status of statuses)
    for (const next of ['draft', status]) expect(options(status).nextStatuses).not.toContain(next);
});
