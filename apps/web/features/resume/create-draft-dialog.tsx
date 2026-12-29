'use client';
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
            });
            await client.invalidateQueries({ queryKey: ['resume-drafts'] });
            router.push(resumeHref(`drafts/${draft.id}`));
          }}
        >
          <Field label={t('Resume name')}>
            <input required name="name" maxLength={160} />
          </Field>
          <Field label={t('Target vacancy')}>
            <select name="vacancyId" required defaultValue={vacancyId}>
              <option value="">{t('Select a vacancy')}</option>
              {vacancies.data.map((vacancy) => (
                <option key={vacancy.id} value={vacancy.id}>
                  {vacancy.company.name} · {vacancy.title}
                </option>
              ))}
            </select>
          </Field>
          <p className="muted">
            {t('The current profile and vacancy description are captured in this draft.')}
          </p>
        </Form>
      )}
    </Dialog>
  );
}
