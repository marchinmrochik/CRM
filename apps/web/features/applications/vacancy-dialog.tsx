'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type Company, type Vacancy } from '../../lib/api';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Dialog, ErrorNotice, Field, Form } from '../../components/ui';
import { useConfirmLeave } from '../../components/unsaved-changes';
import { CompanyDialog } from './company-dialog';

export function VacancyDialog({ vacancy, onClose }: { vacancy?: Vacancy; onClose: () => void }) {
  const { t, label } = useLocale();
  const confirmLeave = useConfirmLeave();
  const refresh = useRefresh();
  const [addingCompany, setAddingCompany] = useState(false);
  const companies = useQuery({
    queryKey: ['companies'],
    queryFn: () => api<Company[]>('companies'),
  });
  const active = companies.data?.filter(
    (company) => !company.archived || company.id === vacancy?.companyId,
  );
  if (addingCompany) return <CompanyDialog onClose={() => setAddingCompany(false)} />;
  return (
    <Dialog
      title={vacancy ? t('Edit vacancy') : t('Save vacancy')}
      onClose={async () => {
        if (await confirmLeave()) onClose();
      }}
    >
      <ErrorNotice error={companies.error} />
      {companies.isPending && <p role="status">{t('Loading companies…')}</p>}
      {active && !active.length && (
        <>
          <p>{t('Add a company before saving a vacancy.')}</p>
          <button className="button primary" onClick={() => setAddingCompany(true)}>
            {t('Add company')}
          </button>
        </>
      )}
      {!!active?.length && (
        <Form
          protectEdits
          onSubmit={(data) =>
            api(
              vacancy ? `vacancies/${vacancy.id}` : 'vacancies',
              {
                ...Object.fromEntries(data),
                source: data.get('source') || 'Manual',
                location: data.get('location') || 'Unknown',
                revision: vacancy?.revision,
              },
              vacancy ? 'PATCH' : 'POST',
            )
          }
          onDone={() => {
            onClose();
            void refresh();
          }}
        >
          <Field label={t('Company')}>
            <select name="companyId" defaultValue={vacancy?.companyId}>
              {active.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                  {company.archived && ` · ${label('archived')}`}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Role title')}>
            <input name="title" required defaultValue={vacancy?.title} maxLength={200} />
          </Field>
          <div className="form-row">
            <Field label={t('Source')}>
              <input
                name="source"
                defaultValue={vacancy?.source === 'Manual' ? '' : vacancy?.source}
                placeholder={t('For example, LinkedIn')}
              />
            </Field>
            <Field label={t('Location / region')}>
              <input
                name="location"
                defaultValue={vacancy?.location === 'Unknown' ? '' : vacancy?.location}
                placeholder={t('City, country or region')}
              />
            </Field>
          </div>
          <Field label={t('Original URL (optional)')}>
            <input name="url" type="url" defaultValue={vacancy?.url} />
          </Field>
          <div className="form-row">
            <Field label={t('Work mode')}>
              <select name="workMode" defaultValue={vacancy?.workMode ?? 'remote'}>
                {['unknown', 'remote', 'hybrid', 'office'].map((value) => (
                  <option key={value} value={value}>
                    {label(value)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Can you work there?')}>
              <select name="eligibility" defaultValue={vacancy?.eligibility ?? 'unknown'}>
                <option value="unknown">{t('Not checked')}</option>
                <option value="eligible">{t('Yes, I can')}</option>
                <option value="ineligible">{t('No, it does not accept me')}</option>
              </select>
            </Field>
          </div>
          <Field label={t('Full job description')}>
            <textarea
              name="description"
              required
              rows={6}
              defaultValue={vacancy?.description}
              maxLength={60000}
            />
          </Field>
        </Form>
      )}
    </Dialog>
  );
}
