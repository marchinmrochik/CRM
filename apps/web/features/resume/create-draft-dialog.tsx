'use client';
import { useState } from 'react';
import Link from 'next/link';
import { VacancyChecks } from '../../components/vacancy-checks';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Vacancy } from '../../lib/api';
import type { Draft, Profile } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Dialog, ErrorNotice, Field, Form, FormActions } from '../../components/ui';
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
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api<Profile | null>('profile'),
  });
  const ready = !!profile.data?.content.facts.some((fact) => fact.approved);
  const [selected, setSelected] = useState(vacancyId);
  const target = vacancies.data?.find((v) => v.id === selected);
  return (
    <Dialog title={t('Create tailored resume')} onClose={onClose}>
      <ErrorNotice error={vacancies.error ?? profile.error} />
      {(vacancies.isPending || profile.isPending) && <p role="status">{t('Loading vacancies…')}</p>}
      {profile.data !== undefined && !ready && (
        <>
          <p>
            <strong>
              {t(
                profile.data
                  ? 'No fact of your profile is confirmed yet.'
                  : 'A resume is made from your profile, and it is still empty.',
              )}
            </strong>
          </p>
          <p className="muted">
            {t(
              profile.data
                ? 'Open the profile and tick the facts that are true. Only they can enter a resume.'
                : 'Load a PDF resume into it or write the facts yourself. A file in the resume library does not fill the profile.',
            )}
          </p>
          <FormActions>
            <Link className="button primary" href={resumeHref('profile')}>
              {t(profile.data ? 'Confirm the facts' : 'Fill in the profile')}
            </Link>
          </FormActions>
        </>
      )}
      {ready && vacancies.data && !vacancies.data.length && (
        <p>{t('There is no vacancy yet. Add one with the button at the top of the page.')}</p>
      )}
      {ready && !!vacancies.data?.length && (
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
