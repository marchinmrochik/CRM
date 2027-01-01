'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Plus } from 'lucide-react';
import { DeleteRecord } from './record-controls';
import { api, type Application, type Vacancy } from '../../lib/api';
import { useAction } from '../../components/actions';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Badge, Empty, ErrorNotice } from '../../components/ui';
import { VacancyChecks } from '../../components/vacancy-checks';
import { VacancyDialog } from './vacancy-dialog';
import './applications.css';

export function VacanciesPage() {
  const { t, label, known } = useLocale();
  const router = useRouter();
  const { error, run } = useAction();
  const [editing, setEditing] = useState<Vacancy | 'new' | null>(null);
  const vacancies = useQuery({
    queryKey: ['vacancies'],
    queryFn: () => api<Vacancy[]>('vacancies'),
  });
  const [creating, setCreating] = useState(false);
  const tasks = useQuery({
    queryKey: ['ai-tasks'],
    queryFn: () => api<Record<string, { state: string }>>('ai/tasks'),
  });
  const available = tasks.data?.['resume.tailor']?.state === 'ready';
  const tailor = async (vacancy: Vacancy) => {
    if (
      available &&
      !(await ask({
        text: t(
          'Send this vacancy and approved resume facts to the configured AI provider. Contact details are omitted.',
        ),
        action: t('Send to AI'),
      }))
    )
      return;
    setCreating(true);
    try {
      const draft = await api<{ id: string; revision: number }>('resume-drafts', {
        vacancyId: vacancy.id,
        vacancyRevision: vacancy.revision,
        name: vacancy.title.slice(0, 160),
      });
      const href = '/resume/drafts/' + draft.id;
      if (available) {
        try {
          await api('resume-drafts/' + draft.id + '/tailor', {
            revision: draft.revision,
            consent: true,
          });
        } catch {
          router.push(href + '?proposal=unavailable');
          return;
        }
      }
      router.push(href);
    } finally {
      setCreating(false);
    }
  };
  const prepare = async (vacancy: Vacancy) => {
    const repeat = (vacancy._count?.applications ?? 0) > 0;
    if (
      repeat &&
      !(await ask({
        text: t('This vacancy already has an application. Create a separate application?'),
        action: t('Create application'),
      }))
    )
      return;
    const application = await api<Application>('applications', {
      vacancyId: vacancy.id,
      allowRepeat: repeat,
    });
    router.push(`/applications/${application.id}`);
  };
  return (
    <>
      <PageHeader title={t('Vacancies')} subtitle={t('Keep the opportunities worth exploring.')}>
        <button className="button primary" onClick={() => setEditing('new')}>
          <Plus size={17} />
          {t('Save vacancy')}
        </button>
      </PageHeader>
      <ErrorNotice error={error ?? vacancies.error} />
      {vacancies.isPending && <p role="status">{t('Loading vacancies…')}</p>}
      {vacancies.data?.map((vacancy) => (
        <section className="panel vacancy-card" key={vacancy.id}>
          <div className="vacancy-heading">
            <div className="company-icon" aria-hidden="true">
              {vacancy.company.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <p className="eyebrow">{vacancy.company.name}</p>
              <h2>{vacancy.title}</h2>
              <p className="muted">
                {[
                  vacancy.location !== 'Unknown' && vacancy.location,
                  vacancy.workMode !== 'unknown' && label(vacancy.workMode),
                  known(vacancy.source),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <Badge value={vacancy.disposition} />
          </div>
          <p className="vacancy-excerpt">{vacancy.description}</p>
          <VacancyChecks vacancy={vacancy} />
          <div className="vacancy-footer">
            <label className="vacancy-state">
              {t('Vacancy status')}
              <select
                aria-label={t('Disposition for {title}', { title: vacancy.title })}
                value={vacancy.disposition}
                onChange={(event) =>
                  void run(() =>
                    api(`vacancies/${vacancy.id}/disposition`, {
                      revision: vacancy.revision,
                      disposition: event.target.value,
                    }),
                  )
                }
              >
                {['inbox', 'shortlisted', 'dismissed', 'archived'].map((value) => (
                  <option value={value} key={value}>
                    {label(value)}
                  </option>
                ))}
              </select>
            </label>
            <div className="button-row">
              <DeleteRecord kind="vacancies" record={vacancy} />
              <button className="button" onClick={() => setEditing(vacancy)}>
                {t('Edit')}
              </button>
              <button
                className="button"
                disabled={creating || tasks.isPending}
                onClick={() => void run(() => tailor(vacancy))}
              >
                {t(available ? 'Tailor with AI' : 'Create resume draft')}
              </button>
              <button className="button primary" onClick={() => void run(() => prepare(vacancy))}>
                {t('Prepare application')}
                <ArrowUpRight size={15} />
              </button>
            </div>
          </div>
        </section>
      ))}
      {vacancies.data && !vacancies.data.length && (
        <Empty title={t('Your next opportunity starts here')}>
          {t(
            'Save a vacancy with its description. You can prepare an application when you are ready.',
          )}
        </Empty>
      )}
      {editing && (
        <VacancyDialog
          vacancy={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
