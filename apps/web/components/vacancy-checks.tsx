'use client';
import { useLocale } from './locale';
import type { Vacancy } from '../lib/api';
import { vacancyChecks } from '../lib/vacancy-checks';

type Source = Pick<Vacancy, 'description'> &
  Partial<Pick<Vacancy, 'applications' | 'location' | 'workMode' | 'eligibility'>>;
export function VacancyChecks({ vacancy }: { vacancy: Source }) {
  const { t, label } = useLocale();
  const lines = vacancyChecks(vacancy.description, vacancy.applications?.[0]?.stopConditions ?? '');
  const fields = [
    // A place that nobody named is nothing to check.
    vacancy.location === 'Unknown' ? '' : vacancy.location,
    vacancy.workMode && vacancy.workMode !== 'unknown' ? label(vacancy.workMode) : '',
    vacancy.eligibility === 'ineligible' ? label(vacancy.eligibility) : '',
  ].filter(Boolean);
  if (!lines.length && !fields.length) return null;
  return (
    <aside className="info-banner vacancy-checks">
      <strong>{t('Check before tailoring')}</strong>
      {fields.length > 0 && <div>{fields.join(' · ')}</div>}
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
