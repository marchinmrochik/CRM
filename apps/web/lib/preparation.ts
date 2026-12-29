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
