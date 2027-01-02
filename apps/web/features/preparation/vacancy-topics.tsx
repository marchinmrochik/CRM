'use client';
import { useEffect, useRef, useState } from 'react';
import { api, type Vacancy } from '../../lib/api';
import type { StudyTopic } from '../../lib/preparation';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field } from '../../components/ui';

/** Adds the technologies of a saved vacancy to the choice. The owner checks and saves it. */
export function VacancyTopics({
  vacancies,
  initial,
  name,
  onSuggest,
}: {
  vacancies: Vacancy[];
  /** The vacancy to start with, or an empty text. */
  initial: string;
  name: (technologyId: string) => string;
  onSuggest: (topics: StudyTopic[]) => void;
}) {
  const { t } = useLocale();
  const [id, setId] = useState('');
  const [found, setFound] = useState<StudyTopic[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const suggest = async (vacancyId: string) => {
    setId(vacancyId);
    setFound(null);
    setError(null);
    if (!vacancyId) return;
    try {
      const topics = await api<StudyTopic[]>(`preparation/vacancies/${vacancyId}/topics`);
      setFound(topics);
      onSuggest(topics);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
  };
  const start = useRef(() => {
    if (vacancies.some((vacancy) => vacancy.id === initial)) void suggest(initial);
  });
  useEffect(() => start.current(), []);
  return (
    <section className="panel settings-field">
      <Field label={t('Take topics from a saved vacancy')}>
        <select value={id} onChange={(event) => void suggest(event.target.value)}>
          <option value="">{t('Choose a vacancy')}</option>
          {vacancies.map((vacancy) => (
            <option key={vacancy.id} value={vacancy.id}>
              {vacancy.title} · {vacancy.company.name}
            </option>
          ))}
        </select>
      </Field>
      <ErrorNotice error={error} />
      <p className="found-topics" role="status">
        {found &&
          (found.length
            ? t('Found and selected: {names}. Check the levels and save.', {
                names: found.map((topic) => name(topic.technologyId)).join(', '),
              })
            : t('No known technologies in this vacancy. Choose topics below.'))}
      </p>
    </section>
  );
}
