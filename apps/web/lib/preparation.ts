import type { Locale } from './translations';

export const levels = ['junior', 'middle', 'senior'] as const;
export type Level = (typeof levels)[number];
/** The names of the levels are the same in all languages. */
export const levelNames: Record<Level, string> = {
  junior: 'Junior',
  middle: 'Middle',
  senior: 'Senior',
};
export const languageNames: Record<Locale, string> = {
  en: 'English',
  ru: 'Русский',
  uk: 'Українська',
};
export const languages = Object.keys(languageNames) as Locale[];
export const questionStates = ['draft', 'approved'] as const;
export type QuestionState = (typeof questionStates)[number];
export const maxWordings = 3;
/** Topics of the ready question set, by their permanent keys. */
export const fullStackTopics = [
  'javascript',
  'typescript',
  'react',
  'nodejs',
  'databases',
  'apis-networks',
  'system-design',
  'application-security',
  'docker-kubernetes',
  'ci-cd',
  'git',
  'algorithms',
  'behavioural',
];
/** How many new questions AI prepares for a topic. */
export const newQuestions = { usual: 15, most: 50, inOneRequest: 5 };

export interface CatalogEntry {
  id: string;
  key: string;
  names: Record<Locale, string>;
  hidden: boolean;
  system: boolean;
  version: number;
}
export interface Technology extends CatalogEntry {
  /** Offered with every direction. */
  shared: boolean;
  directionIds: string[];
  questions: number;
}
export interface Catalog {
  directions: CatalogEntry[];
  technologies: Technology[];
}
export interface StudyTopic {
  technologyId: string;
  level: Level;
}
export interface StudyChoice {
  version: number;
  language: Locale | null;
  topics: StudyTopic[];
}
export interface PreparationOverview extends StudyChoice {
  topics: (StudyTopic & { ready: number; drafts: number; others: number })[];
  questions: number;
}
export interface QuestionContent {
  technologyId: string;
  level: Level;
  language: Locale;
  state: QuestionState;
  wordings: string[];
  keyPoints: string[];
  sourceUrl: string | null;
}
export interface Question extends QuestionContent {
  id: string;
  origin: 'manual' | 'ai' | 'import';
  version: number;
}
export interface QuestionPage {
  items: Question[];
  total: number;
  page: number;
  pageSize: number;
}
export interface ImportRecord {
  number: number;
  status: 'new' | 'duplicate' | 'invalid';
  wording: string | null;
  problems: { field: string; message: string }[];
  technologyId: string | null;
  level: Level | null;
  language: Locale | null;
  state: QuestionState | null;
}
export interface TopicGroup {
  /** Null for the topics that are offered with every direction. */
  direction: CatalogEntry | null;
  technologies: Technology[];
}
/** What the owner can choose from. Hidden entries appear only for the technologies in `keep`. */
export function topicGroups(catalog: Catalog, keep: ReadonlySet<string> = new Set()): TopicGroup[] {
  const offered = (technology: Technology, direction: CatalogEntry | null) =>
    keep.has(technology.id) || !(technology.hidden || direction?.hidden);
  return [...catalog.directions, null]
    .map((direction) => ({
      direction,
      technologies: catalog.technologies.filter(
        (technology) =>
          (direction ? technology.directionIds.includes(direction.id) : technology.shared) &&
          offered(technology, direction),
      ),
    }))
    .filter((group) => group.technologies.length);
}
/** The filters of the question list as they are written in the address and sent to the API. */
export interface QuestionFilters {
  q: string;
  technologyId: string;
  level: string;
  language: string;
  state: string;
}
export const questionQuery = (filters: QuestionFilters) =>
  new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();

export const grades = ['forgot', 'hard', 'good', 'easy'] as const;
export type Grade = (typeof grades)[number];
export const gradeNames: Record<Grade, string> = {
  forgot: 'Forgot',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
};
/** The calendar day a number of days from now on the owner's computer. */
export function dayAfter(days: number, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export interface PlanSettings {
  /** A calendar day such as 2027-01-31. */
  targetDate: string;
  minutesPerDay: number;
  minutesPerQuestion: number;
  questions: number;
  timezone: string;
}
export interface PlanSchedule {
  daysLeft: number;
  phase: 'new' | 'repetition';
  lastNewDay: string;
  repetitionDays: number;
  newPerDay: number;
  fits: boolean;
  /** Changes that make the plan fit, each of them alone. Null when the plan fits. */
  offers: {
    questions: number | null;
    minutesPerDay: number | null;
    targetDate: string | null;
  } | null;
}
interface Postponed {
  reviews: number;
  fresh: number;
}
export interface StudyPlan extends PlanSettings {
  version: number;
  status: 'active' | 'paused' | 'finished';
  /** Planned questions that are not written or not approved yet. */
  missing: number;
  schedule: PlanSchedule | null;
  work: Postponed & { answered: number; postponed: Postponed };
  weak: {
    total: number;
    /** Weak questions and missed key points of each topic, the weakest topic first. */
    topics: { technologyId: string; questions: number; missed: number }[];
    questions: {
      id: string;
      technologyId: string;
      language: Locale;
      wording: string;
      grade: Grade;
      /** Key points that the last answer lacked. */
      missed: string[];
    }[];
  };
}
export interface StudyState {
  available: number;
  drafts: number;
  learned: number;
  plan: StudyPlan | null;
}
export interface StudyQuestion {
  id: string;
  version: number;
  technologyId: string;
  level: Level;
  language: Locale;
  repetition: number;
  wording: string;
  keyPoints: string[];
  sourceUrl: string | null;
  /** What the owner wrote before leaving the page. */
  answer: string;
}
/** What AI thinks of an answer. Key points are named by their number, counted from 1. */
export interface AnswerCheck {
  grade: Grade;
  covered: number[];
  missed: number[];
  advice: string;
}
/** Preparation of questions with AI. */
export interface QuestionJob {
  id: string;
  /** Pausing means that the current batch is still being finished. */
  state: 'running' | 'pausing' | 'paused' | 'finished' | 'cancelled';
  language: Locale;
  topics: (StudyTopic & {
    target: number;
    created: number;
    /** Left out because the owner already has such a question. */
    repeated: number;
    finished: boolean;
    subtopics: string[];
  })[];
  /** Why the job stopped by itself. */
  message: string | null;
  fallback: { id: string; name: string } | null;
}
export interface StudySession {
  status: 'none' | StudyPlan['status'];
  answered?: number;
  left?: number;
  next: StudyQuestion | null;
}
export interface AnswerResult {
  /** False when this repetition was already recorded. */
  recorded: boolean;
  /** Null when the question does not return before the target date. */
  nextDate: string | null;
  session: StudySession;
}

export interface MockSummary {
  id: string;
  title: string;
  mode: 'ai' | 'bank';
  state: 'active' | 'paused' | 'finished';
  level: Level;
  language: Locale;
  createdAt: string;
  answered: number;
}
export interface MockTurn {
  position: number;
  followUp: boolean;
  topic: string;
  question: string;
  answer: string | null;
  /** Empty until the interview ends. */
  keyPoints: string[];
  canStudy: boolean;
}
export interface MockInterview extends Omit<MockSummary, 'answered'> {
  vacancyId: string | null;
  topics: string[];
  questionLimit: number;
  minutes: number;
  reviewEnglish: boolean;
  spentSeconds: number;
  finishedAt: string | null;
  /** The next question is on its way. */
  waiting: boolean;
  turns: MockTurn[];
}
export interface MockReport {
  summary: string;
  turns: {
    position: number;
    grade: Grade;
    strength: string | null;
    missed: number[];
    better: string | null;
    repeat: boolean;
  }[];
}
