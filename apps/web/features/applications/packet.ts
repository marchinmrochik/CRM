import { api } from '../../lib/api';
import type { Locale } from '../../lib/translations';

/** Companies usually expect the letter in the language of the advertisement. */
export const languageOf = (text: string): Locale =>
  (text.match(/[а-яё]/gi)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0) ? 'ru' : 'en';

/** Starts the suggestions of AI, or with `consent: false` only makes a draft for writing by hand. */
export const preparePacket = (
  id: string,
  body: { revision: number; language: Locale; consent: boolean },
) => api<{ draftId: string }>(`applications/${id}/packet`, body);
