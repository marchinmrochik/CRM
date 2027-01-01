export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public requestId?: string,
    public fields?: { field: string; message: string }[],
    public code?: string,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const multipart = body instanceof FormData;
  const response = await fetch(`/api/v1/${path}`, {
    method: body === undefined ? 'GET' : method,
    headers:
      body === undefined
        ? {}
        : {
            'X-Jobhunt-Client': 'web',
            ...(multipart ? {} : { 'Content-Type': 'application/json' }),
          },
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (!response.ok) {
    if (
      response.status === 401 &&
      typeof window !== 'undefined' &&
      !['auth/me', 'auth/login'].includes(path)
    )
      window.dispatchEvent(new Event('jobhunt:session-expired'));
    const error = await response
      .json()
      .catch(() => ({ message: 'Cannot reach the API. Check System activity and retry.' }));
    throw new ApiError(
      error.message ?? error.reason ?? 'Request failed.',
      response.status,
      error.requestId,
      error.fields,
      error.code,
    );
  }
  return response.json() as Promise<T>;
}

export interface Company {
  revision: number;
  id: string;
  name: string;
  website?: string;
  archived: boolean;
}
export interface Vacancy {
  applications?: { stopConditions: string | null }[];
  revision: number;
  id: string;
  title: string;
  description: string;
  source: string;
  url?: string;
  location: string;
  workMode: string;
  eligibility: string;
  disposition: string;
  companyId: string;
  company: Company;
  _count?: { applications: number };
}
export interface Resume {
  id: string;
  name: string;
  size: number;
  version?: { id: string; number: number; name: string };
}
export interface Action {
  id: string;
  title: string;
  dueAt: string;
  completedAt?: string;
  application?: Application;
}
export interface Interview {
  id: string;
  type: string;
  scheduledAt: string;
  timezone: string;
  status: string;
  outcome?: string;
}
export interface Contact {
  id?: string;
  name: string;
  channel: string;
  link: string | null;
}
export interface Application {
  location?: string;
  workMode?: string;
  url?: string;
  level?: string | null;
  stack?: string | null;
  coverLetter?: string | null;
  letterLanguage?: 'en' | 'ru' | null;
  stopConditions?: string | null;
  salaryAmount?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  contacts?: Contact[];
  id: string;
  status: string;
  revision: number;
  createdAt: string;
  submittedAt?: string;
  vacancy: Vacancy;
  vacancySnapshot: {
    stack?: string;
    level?: string;
    stopConditions?: string;
    title: string;
    company: string;
    description: string;
    url?: string;
  };
  resume?: Resume;
  noResume: boolean;
  events: {
    id: string;
    type: string;
    metadata: Record<string, unknown>;
    label: string;
    occurredAt: string;
    recordedAt: string;
  }[];
  notes: { id: string; content: string; createdAt: string }[];
  actions: Action[];
  interviews: Interview[];
}
export type ApplicationRow = Pick<
  Application,
  'id' | 'revision' | 'status' | 'submittedAt' | 'actions'
> & {
  resumeId?: string | null;
  vacancy: { title: string; source: string; company: { name: string } };
};
export interface List {
  sources: string[];
  items: ApplicationRow[];
  total: number;
  page: number;
  pageSize: number;
}
export interface Overview {
  groups: { status: string; _count: { _all: number } }[];
  vacancies: number;
  actions: Action[];
  submitted: number;
}
export interface Health {
  api: string;
  database: string;
  observedAt: string;
  startedAt: string;
  worker: string;
  workerStartedAt: string | null;
  redis: string;
  ai: string;
}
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
];
export const closedStatuses = ['accepted', 'rejected', 'no_response', 'withdrawn'];
/** Statuses that the API accepts after the present one, so that the menu offers nothing else. */
export const nextStatuses = (current: string, submitted: boolean) =>
  statuses.filter(
    (next) =>
      next !== current &&
      (submitted
        ? next !== 'draft' && (next !== 'accepted' || current === 'offer')
        : ['applied', 'withdrawn'].includes(next)),
  );
export const label = (value: string) =>
  value.replaceAll('_', ' ').replace(/^./, (s) => s.toUpperCase());
export const date = (value?: string) =>
  value
    ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(value),
      )
    : '—';
export const iso = (value: FormDataEntryValue | null) => new Date(String(value)).toISOString();
