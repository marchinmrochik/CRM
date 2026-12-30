'use client';
import { useState } from 'react';
import { VacancyChecks } from '../../components/vacancy-checks';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Vacancy } from '../../lib/api';
import type { Draft } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Dialog, ErrorNotice, Field, Form } from '../../components/ui';
import { useResumeHref } from './links';

export function CreateDraftDialog({
  vacancyId,
  onClose,
}: {
  vacancyId: string;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const client = useQueryClient();
  const router = useRouter();
  const resumeHref = useResumeHref();
  const vacancies = useQuery({
    queryKey: ['vacancies'],
    queryFn: () => api<Vacancy[]>('vacancies'),
  });
  const [selected, setSelected] = useState(vacancyId);
  const target = vacancies.data?.find((v) => v.id === selected);
  return (
    <Dialog title={t('Create tailored resume')} onClose={onClose}>
      <ErrorNotice error={vacancies.error} />
      {vacancies.isPending && <p role="status">{t('Loading vacancies…')}</p>}
      {vacancies.data && (
        <Form
          submit={t('Create draft')}
          onSubmit={async (data) => {
            const draft = await api<Draft>('resume-drafts', {
              name: data.get('name'),
              vacancyId: data.get('vacancyId'),
              vacancyRevision: target?.revision,
            });
            await client.invalidateQueries({ queryKey: ['resume-drafts'] });
            // Back returns to the list and must not open this window again.
            history.replaceState(null, '', resumeHref());
            router.push(resumeHref(`drafts/${draft.id}`));
          }}
        >
          <Field label={t('Resume name')}>
            <input
              key={target?.id}
              required
              name="name"
              maxLength={160}
              defaultValue={target && `${target.title} · ${target.company.name}`.slice(0, 160)}
            />
          </Field>
          <Field label={t('Target vacancy')}>
            <select
              name="vacancyId"
              required
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">{t('Select a vacancy')}</option>
              {vacancies.data.map((vacancy) => (
                <option key={vacancy.id} value={vacancy.id}>
                  {vacancy.company.name} · {vacancy.title}
                </option>
              ))}
            </select>
          </Field>
          {target && <VacancyChecks vacancy={target} />}
          <p className="muted">
            {t('The current profile and vacancy description are captured in this draft.')}
          </p>
        </Form>
      )}
    </Dialog>
  );
}
