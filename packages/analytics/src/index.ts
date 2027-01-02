export const milestoneKinds = [
  'recruiter_response',
  'human_interaction',
  'interview',
  'final_interview',
  'offer',
] as const;
export type Milestone = (typeof milestoneKinds)[number] | 'positive_response';
export type EvidenceEvent = {
  id: string;
  type: string;
  occurredAt: string;
  recordedAt?: string;
  metadata: Record<string, unknown>;
};
export type AnalyticsApplication = {
  id: string;
  title: string;
  company: string;
  source: string;
  channel: string;
  status: string;
  submittedAt: string | null;
  resumeKey: string;
  resumeLabel: string;
  resumeVersionId: string | null;
  events: EvidenceEvent[];
  interviews: { id: string; type: string }[];
};
export type CohortFilters = {
  from?: string;
  to?: string;
  source?: string;
  channel?: string;
  resumeKey?: string;
};
export type Evidence = {
  milestones: Partial<Record<Milestone, string>>;
  invalid: number;
  reopened: boolean;
};
const time = (value: string) => Date.parse(value);
export function evidence(application: AnalyticsApplication, asOf: string): Evidence {
  const milestones: Evidence['milestones'] = {};
  let invalid = 0;
  if (!application.submittedAt) return { milestones, invalid, reopened: false };
  const start = time(application.submittedAt),
    end = time(asOf);
  const voided = new Set(
    application.events
      .filter((e) => e.type === 'milestone_voided' && time(e.occurredAt) <= end)
      .map((e) => String(e.metadata.eventId)),
  );
  const add = (kind: Milestone, at: string) => {
    const timestamp = time(at);
    if (!Number.isFinite(timestamp) || timestamp < start || timestamp > end) {
      invalid++;
      return;
    }
    if (!milestones[kind] || timestamp < time(milestones[kind]!)) milestones[kind] = at;
  };
  for (const event of application.events) {
    if (voided.has(event.id)) continue;
    if (
      event.type === 'milestone_recorded' &&
      (milestoneKinds as readonly unknown[]).includes(event.metadata.kind)
    )
      add(event.metadata.kind as Milestone, event.occurredAt);
    if (
      event.type === 'status_changed' &&
      ['offer_received', 'offer'].includes(String(event.metadata.to))
    )
      add('offer', event.occurredAt);
    if (event.type === 'interview_completed') {
      add('interview', event.occurredAt);
      const interview = application.interviews.find((i) => i.id === event.metadata.interviewId);
      if (interview?.type === 'final') add('final_interview', event.occurredAt);
    }
  }
  return {
    milestones,
    invalid,
    reopened: application.events.some(
      (e) =>
        e.type === 'status_changed' && e.metadata.reopened === true && time(e.occurredAt) <= end,
    ),
  };
}
const stagesFromStatus = ['recruiter_response', 'positive_response', 'interview', 'offer'] as const;
/** A refusal is an answer too, but not a sign of interest. */
const positive = ['responded', 'in_progress', 'interview', 'offer', 'offer_received', 'accepted'];
export function statusEvidence(application: AnalyticsApplication, asOf: string): Evidence {
  const start = time(application.submittedAt!),
    end = time(asOf);
  const changes = application.events.filter(
    (e) => e.type === 'status_changed' && (!e.recordedAt || time(e.recordedAt) <= end),
  );
  const replaced = new Set(
    changes
      .filter(
        (e) =>
          time(e.occurredAt) >= start &&
          time(e.occurredAt) <= end &&
          typeof e.metadata.corrects === 'string',
      )
      .map((e) => e.metadata.corrects),
  );
  const milestones: Evidence['milestones'] = {};
  let invalid = 0,
    reopened = false;
  for (const event of changes) {
    if (replaced.has(event.id)) continue;
    const at = time(event.occurredAt);
    if (!Number.isFinite(at) || at < start || at > end) {
      invalid++;
      continue;
    }
    const status = String(event.metadata.to);
    if (event.metadata.reopened === true) reopened = true;
    const record = (stage: Milestone) => {
      if (!milestones[stage] || time(milestones[stage]!) > at) milestones[stage] = event.occurredAt;
    };
    if (positive.includes(status) || status === 'rejected') record('recruiter_response');
    if (positive.includes(status)) record('positive_response');
    if (status === 'interview') record('interview');
    if (['offer', 'offer_received', 'accepted'].includes(status)) record('offer');
  }
  return { milestones, invalid, reopened };
}
function weekStart(iso: string) {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
const pct = (count: number, denominator: number) =>
  denominator ? Math.round((count / denominator) * 1000) / 10 : null;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b),
    n = sorted.length;
  return n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null;
};
type Observed = AnalyticsApplication & { evidence: Evidence };
function metrics(rows: Observed[], asOf: string) {
  const stages = stagesFromStatus.map((kind, index) => {
    const count = rows.filter((r) => r.evidence.milestones[kind]).length;
    const previous = index ? stagesFromStatus[index - 1] : null;
    const denominator = previous
      ? rows.filter((r) => r.evidence.milestones[previous]).length
      : rows.length;
    const both = previous
      ? rows.filter((r) => r.evidence.milestones[kind] && r.evidence.milestones[previous]).length
      : count;
    return {
      kind,
      count,
      denominator: rows.length,
      percent: pct(count, rows.length),
      transition: { count: both, denominator, percent: pct(both, denominator) },
      missingEarlierEvidence: rows.filter(
        (r) =>
          !r.evidence.milestones[kind] &&
          stagesFromStatus.slice(index + 1).some((k) => r.evidence.milestones[k]),
      ).length,
    };
  });
  const unresolved = rows.filter(
    (r) => !['accepted', 'rejected', 'withdrawn', 'no_response'].includes(r.status),
  );
  const delays = rows
    .flatMap((r) =>
      r.evidence.milestones.recruiter_response
        ? [(time(r.evidence.milestones.recruiter_response) - time(r.submittedAt!)) / 3600000]
        : [],
    )
    .sort((a, b) => a - b);
  const reached = (stage: Milestone) =>
    rows.filter((r) => r.evidence.milestones[stage]).map((r) => r.id);
  const age = (r: Observed) => (time(asOf) - time(r.submittedAt!)) / 86400000;
  return {
    ids: {
      all: rows.map((r) => r.id),
      recruiter_response: reached('recruiter_response'),
      positive_response: reached('positive_response'),
      interview: reached('interview'),
      offer: reached('offer'),
      unresolved: unresolved.map((r) => r.id),
      unanswered: rows.filter((r) => !r.evidence.milestones.recruiter_response).map((r) => r.id),
      accepted: rows.filter((r) => r.status === 'accepted').map((r) => r.id),
      rejected: rows.filter((r) => r.status === 'rejected').map((r) => r.id),
      withdrawn: rows.filter((r) => r.status === 'withdrawn').map((r) => r.id),
      no_response: rows.filter((r) => r.status === 'no_response').map((r) => r.id),
      reopened: rows.filter((r) => r.evidence.reopened).map((r) => r.id),
    },
    submitted: rows.length,
    stages,
    unresolved: unresolved.length,
    accepted: rows.filter((r) => r.status === 'accepted').length,
    rejected: rows.filter((r) => r.status === 'rejected').length,
    withdrawn: rows.filter((r) => r.status === 'withdrawn').length,
    noRecordedResponse: rows.filter((r) => !r.evidence.milestones.recruiter_response).length,
    reopened: rows.filter((r) => r.evidence.reopened).length,
    evidenceIssues: rows.reduce((sum, r) => sum + r.evidence.invalid, 0),
    unresolvedAge: {
      week: unresolved.filter((r) => age(r) <= 7).length,
      month: unresolved.filter((r) => age(r) > 7 && age(r) <= 30).length,
      older: unresolved.filter((r) => age(r) > 30).length,
    },
    responseTime: {
      sample: delays.length,
      medianHours: median(delays),
      p90Hours: delays.length ? delays[Math.ceil(delays.length * 0.9) - 1] : null,
    },
  };
}
export function buildReport(
  applications: AnalyticsApplication[],
  filters: CohortFilters,
  asOf: string,
) {
  const start = filters.from ? time(`${filters.from}T00:00:00.000Z`) : -Infinity;
  const end = filters.to ? time(`${filters.to}T00:00:00.000Z`) + 86400000 : Infinity;
  const cohort = applications.filter(
    (r) =>
      r.submittedAt &&
      time(r.submittedAt) >= start &&
      time(r.submittedAt) < end &&
      time(r.submittedAt) <= time(asOf),
  );
  const rows = cohort
    .filter(
      (r) =>
        (!filters.source || r.source === filters.source) &&
        (!filters.channel || r.channel === filters.channel) &&
        (!filters.resumeKey || r.resumeKey === filters.resumeKey),
    )
    .map((r) => ({ ...r, evidence: statusEvidence(r, asOf) }));
  const group = (key: 'source' | 'channel' | 'resumeKey') => {
    const groups = new Map<string, Observed[]>();
    for (const row of rows) {
      const members = groups.get(row[key]) ?? [];
      members.push(row);
      groups.set(row[key], members);
    }
    return [...groups.keys()].sort().map((value) => {
      const members = groups.get(value)!;
      return {
        key: value,
        label: key === 'resumeKey' ? members[0].resumeLabel : value,
        smallSample: members.length < 5,
        ...metrics(members, asOf),
      };
    });
  };
  const weeks = new Map<string, string[]>();
  for (const row of rows) {
    const key = weekStart(row.submittedAt!);
    const ids = weeks.get(key) ?? [];
    ids.push(row.id);
    weeks.set(key, ids);
  }
  return {
    schemaVersion: 3,
    weekly: [...weeks.keys()].sort().map((week) => ({ week, ids: weeks.get(week)! })),
    members: rows.map(({ id, title, company }) => ({ id, title, company })),
    asOf,
    filters,
    ...metrics(rows, asOf),
    sources: group('source'),
    channels: group('channel'),
    resumes: group('resumeKey'),
    dimensions: {
      sources: [...new Set(cohort.map((r) => r.source))].sort(),
      channels: [...new Set(cohort.map((r) => r.channel))].sort(),
      resumes: [
        ...new Map(
          cohort.map((r) => [r.resumeKey, { key: r.resumeKey, label: r.resumeLabel }]),
        ).values(),
      ].sort((a, b) => a.label.localeCompare(b.label)),
    },
    applications: [...rows]
      .sort((a, b) => time(b.submittedAt!) - time(a.submittedAt!))
      .slice(0, 50)
      .map(({ events: _events, interviews: _interviews, ...row }) => {
        void _events;
        void _interviews;
        return {
          ...row,
          legacyEvidence: evidence({ ...row, events: _events, interviews: _interviews }, asOf),
        };
      }),
    detailLimit: 50,
  };
}
export type AnalyticsReport = ReturnType<typeof buildReport>;
