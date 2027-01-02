import { describe, expect, it } from 'vitest';
import { buildReport, evidence, type AnalyticsApplication } from '../packages/analytics/src';
const asOf = '2026-10-05T12:00:00.000Z';
const app = (patch: Partial<AnalyticsApplication> = {}): AnalyticsApplication => ({
  id: 'one',
  title: 'Role',
  company: 'Example',
  source: 'Captured source',
  channel: 'unknown',
  status: 'in_progress',
  submittedAt: '2026-09-01T00:00:00.000Z',
  resumeKey: 'version-one',
  resumeLabel: 'Sent version · v1',
  resumeVersionId: 'version-id',
  events: [],
  interviews: [],
  ...patch,
});
const event = (id: string, kind: string, occurredAt: string, type = 'milestone_recorded') => ({
  id,
  type: type === 'milestone_recorded' ? 'status_changed' : type,
  occurredAt,
  metadata: { to: kind === 'recruiter_response' ? 'responded' : kind },
});
describe('submission cohort analytics', () => {
  it('excludes drafts, future submissions and counts each stage once with its earliest evidence', () => {
    const rows = [
      app({
        events: [
          event('a', 'recruiter_response', '2026-09-03T00:00:00.000Z'),
          event('b', 'recruiter_response', '2026-09-02T00:00:00.000Z'),
        ],
      }),
      app({ id: 'draft', submittedAt: null }),
      app({ id: 'future', submittedAt: '2026-10-06T00:00:00.000Z' }),
    ];
    const report = buildReport(rows, {}, asOf);
    expect(report.submitted).toBe(1);
    expect(report.stages[0].count).toBe(1);
    expect(report.responseTime).toEqual({ sample: 1, medianHours: 24, p90Hours: 24 });
  });
  it('counts a direct offer as an answer without inventing an interview', () => {
    const rows = [
      app({ id: 'skip', events: [event('a', 'offer', '2026-09-05T00:00:00.000Z')] }),
      app({
        id: 'response',
        events: [event('b', 'recruiter_response', '2026-09-02T00:00:00.000Z')],
      }),
    ];
    const report = buildReport(rows, {}, asOf);
    expect(report.stages[0]).toMatchObject({
      count: 2,
      denominator: 2,
      percent: 100,
      missingEarlierEvidence: 0,
    });
    expect(report.stages[3].transition).toEqual({ count: 0, denominator: 0, percent: null });
    expect(report.noRecordedResponse).toBe(0);
    expect(report.stages[2].missingEarlierEvidence).toBe(1);
  });
  it('preserves historical offers after rejection and reopening while current outcomes remain unresolved', () => {
    const application = app({
      events: [
        {
          id: 'offer',
          type: 'status_changed',
          occurredAt: '2026-09-08T00:00:00.000Z',
          metadata: { to: 'offer_received' },
        },
        {
          id: 'reopen',
          type: 'status_changed',
          occurredAt: '2026-09-10T00:00:00.000Z',
          metadata: { to: 'in_progress', reopened: true },
        },
      ],
    });
    const report = buildReport([application], {}, asOf);
    expect(report.stages[3].count).toBe(1);
    expect(report.unresolved).toBe(1);
    expect(report.reopened).toBe(1);
    expect(report.rejected).toBe(0);
    expect(report.unresolvedAge.older).toBe(1);
  });
  it('applies append-only corrections and rejects out-of-range evidence without zeroing missing responses', () => {
    const application = app({
      events: [
        event('response', 'recruiter_response', '2026-09-02T00:00:00.000Z'),
        {
          id: 'void',
          type: 'status_changed',
          occurredAt: '2026-09-03T00:00:00.000Z',
          metadata: { corrects: 'response', to: 'applied' },
        },
        event('early', 'interview', '2026-08-01T00:00:00.000Z'),
        event('late', 'offer', '2026-11-01T00:00:00.000Z'),
      ],
    });
    const report = buildReport([application], {}, asOf);
    expect(report.responseTime.sample).toBe(0);
    expect(report.responseTime.medianHours).toBeNull();
    expect(report.evidenceIssues).toBe(2);
  });
  it('counts completed final interviews but excludes scheduled or cancelled appointments', () => {
    const application = app({
      interviews: [{ id: 'final', type: 'final' }],
      events: [
        {
          id: 'complete',
          type: 'interview_completed',
          occurredAt: '2026-09-03T00:00:00.000Z',
          metadata: { interviewId: 'final' },
        },
        {
          id: 'scheduled',
          type: 'interview_scheduled',
          occurredAt: '2026-09-02T00:00:00.000Z',
          metadata: {},
        },
      ],
    });
    const observed = evidence(application, asOf).milestones;
    expect(observed.interview).toBeDefined();
    expect(observed.final_interview).toBeDefined();
    expect(observed.human_interaction).toBeUndefined();
  });
  it('counts a refusal as an answer but not as interest, and compares channels', () => {
    const rows = [
      app({
        id: 'refused',
        channel: 'job_site',
        events: [event('a', 'rejected', '2026-09-03T00:00:00.000Z')],
      }),
      app({
        id: 'invited',
        channel: 'referral',
        events: [event('b', 'interview', '2026-09-04T00:00:00.000Z')],
      }),
      app({ id: 'silent', channel: 'job_site' }),
    ];
    const report = buildReport(rows, {}, asOf);
    expect(report.ids.recruiter_response).toEqual(['refused', 'invited']);
    expect(report.ids.positive_response).toEqual(['invited']);
    expect(report.stages.map((stage) => stage.kind)).toEqual([
      'recruiter_response',
      'positive_response',
      'interview',
      'offer',
    ]);
    expect(report.channels.map(({ key, ids }) => [key, ids.positive_response.length])).toEqual([
      ['job_site', 0],
      ['referral', 1],
    ]);
    const sites = buildReport(rows, { channel: 'job_site' }, asOf);
    expect(sites.submitted).toBe(2);
    expect(sites.dimensions.channels).toEqual(['job_site', 'referral']);
  });
  it('uses inclusive UTC submission days and keeps source and sent-resume groups stable', () => {
    const rows = [
      app({ id: 'start', submittedAt: '2026-09-01T00:00:00.000Z' }),
      app({
        id: 'end',
        submittedAt: '2026-09-01T23:59:59.999Z',
        source: 'Other source',
        resumeKey: 'two',
        resumeLabel: 'Other version',
      }),
      app({ id: 'next', submittedAt: '2026-09-02T00:00:00.000Z' }),
    ];
    const report = buildReport(rows, { from: '2026-09-01', to: '2026-09-01' }, asOf);
    expect(report.submitted).toBe(2);
    expect(report.sources).toHaveLength(2);
    expect(report.resumes).toHaveLength(2);
    expect(report.sources.every((s) => s.smallSample)).toBe(true);
    const subset = buildReport(
      rows,
      { from: '2026-09-01', to: '2026-09-01', source: 'Other source' },
      asOf,
    );
    expect(subset.submitted).toBe(1);
    expect(subset.dimensions.sources).toHaveLength(2);
  });
  it('reports known medians and nearest-rank p90 with their actual sample size', () => {
    const rows = [1, 2, 3, 4].map((n) =>
      app({
        id: String(n),
        events: [event(String(n), 'recruiter_response', `2026-09-0${n + 1}T00:00:00.000Z`)],
      }),
    );
    rows.push(app({ id: 'unanswered' }));
    expect(buildReport(rows, {}, asOf).responseTime).toEqual({
      sample: 4,
      medianHours: 60,
      p90Hours: 96,
    });
  });
  it('keeps empty denominators null and limits detail rows without truncating aggregates', () => {
    const empty = buildReport([], {}, asOf);
    expect(empty.stages.every((s) => s.percent === null)).toBe(true);
    const report = buildReport(
      Array.from({ length: 65 }, (_, i) => app({ id: String(i) })),
      {},
      asOf,
    );
    expect(report.submitted).toBe(65);
    expect(report.applications).toHaveLength(50);
  });
});

it('reports hand-counted status cohorts with corrections, weekly membership, sources and versions', () => {
  const at = (day: number) => new Date(Date.UTC(2026, 8, day)).toISOString();
  const change = (to: string, day: number) => event(to, to, at(day));
  const rows = [
    app({ id: 'a', status: 'rejected', events: [change('rejected', 2)] }),
    app({ id: 'b', status: 'offer', events: [change('offer', 4)] }),
    app({ id: 'c', status: 'interview', events: [change('interview', 6), change('responded', 3)] }),
    app({ id: 'd', status: 'no_response', events: [change('no_response', 24)] }),
    app({
      id: 'e',
      status: 'accepted',
      source: 'Other',
      resumeKey: 'other',
      submittedAt: at(7),
      events: [change('accepted', 11)],
    }),
    app({
      id: 'f',
      status: 'withdrawn',
      submittedAt: at(7),
      events: [
        change('interview', 9),
        { ...change('withdrawn', 11), metadata: { to: 'withdrawn', corrects: 'interview' } },
      ],
    }),
  ];
  const r = buildReport(rows, {}, asOf);
  expect(r.stages.map((s) => [s.count, s.percent])).toEqual([
    [4, 66.7],
    [3, 50],
    [1, 16.7],
    [2, 33.3],
  ]);
  expect(r.responseTime).toEqual({ sample: 4, medianHours: 60, p90Hours: 96 });
  expect(r.ids.recruiter_response).toEqual(['a', 'b', 'c', 'e']);
  expect(r.ids.interview).toEqual(['c']);
  expect(r.ids.offer).toEqual(['b', 'e']);
  expect(r.ids.unresolved).toEqual(['b', 'c']);
  expect(r.weekly).toEqual([
    { week: '2026-08-31', ids: ['a', 'b', 'c', 'd'] },
    { week: '2026-09-07', ids: ['e', 'f'] },
  ]);
  expect(r.sources.map((s) => s.submitted)).toEqual([5, 1]);
  expect(r.sources[1].smallSample).toBe(true);
  expect(r.resumes.find((g) => g.key === 'other')!.ids.offer).toEqual(['e']);
  expect(
    buildReport([app({ events: [{ ...change('interview', 4), recordedAt: at(55) }] })], {}, asOf)
      .responseTime.sample,
  ).toBe(0);
});
it('keeps corrected legacy evidence in the preview without affecting status metrics', () => {
  const legacy = {
    id: 'old',
    type: 'milestone_recorded',
    occurredAt: '2026-09-02T00:00:00Z',
    metadata: { kind: 'recruiter_response' },
  };
  const r = buildReport([app({ events: [legacy] })], {}, asOf);
  expect(r.stages[0].count).toBe(0);
  expect(r.applications[0].legacyEvidence.milestones.recruiter_response).toBe(legacy.occurredAt);
  const corrected = app({
    events: [
      legacy,
      { ...legacy, id: 'void', type: 'milestone_voided', metadata: { eventId: 'old' } },
    ],
  });
  expect(evidence(corrected, asOf).milestones).toEqual({});
});
