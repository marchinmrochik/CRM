import type { Grade } from './preparation';

export const englishLevels = {
  B1: 'B1 — I can explain simple things',
  B2: 'B2 — I can discuss my work',
  C1: 'C1 — I speak freely',
} as const;
export type EnglishLevel = keyof typeof englishLevels;
export const cardKinds = {
  introduction: 'About me',
  experience: 'My experience',
  recruiter: 'Recruiter call',
  behavioural: 'Behavioural questions',
  vocabulary: 'Technical words',
  mistake: 'My mistakes',
  own: 'My cards',
} as const;
export type CardKind = keyof typeof cardKinds;
export interface EnglishCard {
  key: string;
  kind: CardKind;
  prompt: string;
  points: string[];
  /** Key of the direction that a word belongs to. */
  topic?: string;
  /** In Russian. */
  translation?: string;
  repetition: number;
  answer: string;
  state: 'new' | 'due' | 'later';
  dueOn: string | null;
  lastGrade: Grade | null;
}
export interface EnglishState {
  level: EnglishLevel;
  cards: EnglishCard[];
  answeredToday: number;
}
export const mistakeKinds: Record<string, string> = {
  article: 'Articles',
  tense: 'Tenses',
  agreement: 'Subject and verb',
  plural: 'Singular and plural',
  preposition: 'Prepositions',
  word_order: 'Word order',
  word_choice: 'Choice of words',
  word_form: 'Form of a word',
  missing_word: 'Missing word',
  other: 'Other',
};
export interface EnglishReview {
  answers: { number: number; corrected: string }[];
  mistakes: {
    number: number;
    kind: string;
    quote: string;
    correction: string;
    explanation: string;
  }[];
}
/** The card to practise next: what is due first, then new ones in their order. */
export const nextCard = (cards: readonly EnglishCard[], after?: string) => {
  const open = cards.filter((card) => card.key !== after && card.state !== 'later');
  return (
    open
      .filter((card) => card.state === 'due')
      .sort((a, b) => a.dueOn!.localeCompare(b.dueOn!))
      .at(0) ?? open.find((card) => card.state === 'new')
  );
};
export const practiceAddress = (key: string, voice = false) =>
  `/preparation/english/practice${voice ? '/voice' : ''}?${new URLSearchParams({ card: key })}`;
export const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
