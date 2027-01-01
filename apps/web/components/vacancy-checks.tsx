'use client';
import { useLocale } from './locale';
import type { Vacancy } from '../lib/api';
import { vacancyChecks } from '../lib/vacancy-checks';

type Source = Pick<Vacancy, 'description'> & Partial<Pick<Vacancy, 'applications' | 'eligibility'>>;
export function VacancyChecks({ vacancy }: { vacancy: Source }) {
  const { t } = useLocale();
  const lines = vacancyChecks(vacancy.description, vacancy.applications?.[0]?.stopConditions ?? '');
  const closed = vacancy.eligibility === 'ineligible';
  if (!lines.length && !closed) return null;
  return (
    <aside className="info-banner vacancy-checks">
      <strong>{t('Check before tailoring')}</strong>
      {closed && <div>{t('You marked that it does not accept you.')}</div>}
      {lines.length > 0 && (
        <ul>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </aside>
  );
}
