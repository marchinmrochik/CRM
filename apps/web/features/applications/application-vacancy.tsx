'use client';
import type { Application } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { VacancyChecks } from '../../components/vacancy-checks';

export function ApplicationVacancy({ application: a }: { application: Application }) {
  const { t } = useLocale();
  const { description, url } = a.vacancySnapshot;
  return (
    <section className="panel">
      <h2>{t('Text of the vacancy')}</h2>
      <p className="muted">
        {t(
          a.submittedAt
            ? 'The text stays as it was when you applied.'
            : 'You can correct it with “Edit details” in the overview until you apply.',
        )}
      </p>
      <VacancyChecks
        vacancy={{
          description,
          eligibility: a.vacancy.eligibility,
          applications: [{ id: a.id, status: a.status, stopConditions: a.stopConditions ?? null }],
        }}
      />
      <p className="description">{description}</p>
      {url && (
        <a href={url} target="_blank" rel="noreferrer">
          {t('Open original listing ↗')}
        </a>
      )}
    </section>
  );
}
