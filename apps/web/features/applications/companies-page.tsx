'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { DeleteRecord } from './record-controls';
import { api, type Company } from '../../lib/api';
import { useAction } from '../../components/actions';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Badge, Empty, ErrorNotice } from '../../components/ui';
import { CompanyDialog } from './company-dialog';
import './applications.css';

export function CompaniesPage() {
  const { t } = useLocale();
  const { error, run } = useAction();
  const [editing, setEditing] = useState<Company | 'new' | null>(null);
  const companies = useQuery({
    queryKey: ['companies'],
    queryFn: () => api<Company[]>('companies'),
  });
  return (
    <>
      <PageHeader
        title={t('Companies')}
        subtitle={t('The people and teams behind your next role.')}
      >
        <button className="button primary" onClick={() => setEditing('new')}>
          <Plus size={17} />
          {t('Add company')}
        </button>
      </PageHeader>
      <ErrorNotice error={error ?? companies.error} />
      {companies.isPending && <p role="status">{t('Loading companies…')}</p>}
      <div className="cards-grid">
        {companies.data?.map((company) => (
          <section className="panel" key={company.id}>
            <div className="company-icon" aria-hidden="true">
              {company.name.slice(0, 2).toUpperCase()}
            </div>
            <h2>{company.name}</h2>
            <p className="muted">
              {company.website ? (
                <a href={company.website} target="_blank" rel="noreferrer">
                  {t('Company website ↗')}
                </a>
              ) : (
                t('No website saved')
              )}
            </p>
            <DeleteRecord kind="companies" record={company} />
            {company.archived ? (
              <>
                <Badge value="archived" />
                <button className="button" onClick={() => setEditing(company)}>
                  {t('Edit')}
                </button>
              </>
            ) : (
              <div className="button-row">
                <button className="button" onClick={() => setEditing(company)}>
                  {t('Edit')}
                </button>
                <button
                  className="text-button"
                  onClick={async () => {
                    const text = t('Archive this company? Existing history will be preserved.');
                    if (await ask({ text, action: t('Archive') }))
                      void run(() =>
                        api(`companies/${company.id}/archive`, { revision: company.revision }),
                      );
                  }}
                >
                  {t('Archive')}
                </button>
              </div>
            )}
          </section>
        ))}
      </div>
      {companies.data && !companies.data.length && (
        <Empty title={t('Start with a company')}>
          {t('Add the teams you would like to work with.')}
        </Empty>
      )}
      {editing && (
        <CompanyDialog
          company={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
