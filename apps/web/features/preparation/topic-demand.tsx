'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { StudyTopic } from '../../lib/preparation';
import { useLocale } from '../../components/locale';

interface Demand {
  vacancies: number;
  topics: (StudyTopic & { count: number; known: boolean })[];
}
/** With fewer vacancies one advertisement would decide everything. */
const enough = 3;
const shown = 12;

/** What the saved vacancies ask for, so that the owner studies what is asked. */
export function TopicDemand({
  name,
  isChosen,
  onAdd,
}: {
  name: (technologyId: string) => string;
  isChosen: (technologyId: string) => boolean;
  onAdd: (topics: StudyTopic[]) => void;
}) {
  const { t } = useLocale();
  const { data } = useQuery({
    queryKey: ['topic-demand'],
    queryFn: () => api<Demand>('preparation/demand'),
  });
  if (!data || data.vacancies < enough || !data.topics.length) return null;
  return (
    <section className="panel">
      <h2>{t('What your vacancies ask for')}</h2>
      <p className="muted">
        {t(
          'Counted in the texts of your own vacancies: {count}. Topics without a fact in the profile are marked.',
          { count: data.vacancies },
        )}
      </p>
      <ul className="topic-demand">
        {data.topics.slice(0, shown).map(({ technologyId, level, count, known }) => (
          <li key={technologyId}>
            <span>
              <strong>{name(technologyId)}</strong>{' '}
              {t('{count} of {total}', { count, total: data.vacancies })}
              {!known && <span className="muted"> · {t('not in the profile')}</span>}
            </span>
            {isChosen(technologyId) ? (
              <span className="muted">{t('Chosen')}</span>
            ) : (
              <button
                type="button"
                className="button"
                aria-label={t('Add the topic {name}', { name: name(technologyId) })}
                onClick={() => onAdd([{ technologyId, level }])}
              >
                {t('Add')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
