'use client';
import Link from 'next/link';
import { stage, type ApplicationRow } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { Badge, Empty } from '../../components/ui';
import './applications.css';

export function ApplicationTable({ data }: { data: ApplicationRow[] }) {
  const { t, date, known } = useLocale();
  if (!data.length)
    return (
      <Empty title={t('Room for your next opportunity')}>
        {t('Save a vacancy with the button at the top of the page. Matching records appear here.')}
      </Empty>
    );
  return (
    <div className="table-scroll">
      <table className="application-table">
        <thead>
          <tr>
            <th scope="col">{t('Company & role')}</th>
            <th scope="col">{t('Status')}</th>
            <th scope="col">{t('Source')}</th>
            <th scope="col">{t('Submitted')}</th>
            <th scope="col">{t('Next action')}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((application) => (
            <tr key={application.id}>
              <td>
                <Link className="table-link" href={`/applications/${application.id}`}>
                  <strong>{application.vacancy.company.name}</strong>
                  <span>{application.vacancy.title}</span>
                </Link>
              </td>
              <td data-label={t('Status')}>
                <Badge value={stage(application.status)} />
              </td>
              <td data-label={t('Source')}>{known(application.vacancy.source)}</td>
              <td data-label={t('Submitted')}>{date(application.submittedAt)}</td>
              <td data-label={t('Next action')}>
                {application.actions?.[0] ? (
                  <span className="next-action">
                    <strong>{application.actions[0].title}</strong>
                    <small>{date(application.actions[0].dueAt)}</small>
                  </span>
                ) : (
                  <span className="muted">{t('No action set')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
