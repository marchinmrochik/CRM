'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError, stage, type Application } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageTitle } from '../../components/page-header';
import { Tabs } from '../../components/tabs';
import { Badge, ErrorNotice } from '../../components/ui';
import { ApplicationDocuments } from './application-documents';
import { ApplicationHistory } from './application-history';
import { ApplicationInterviews } from './application-interviews';
import { ApplicationOverview } from './application-overview';
import { ApplicationVacancy } from './application-vacancy';
import { applicationHref, applicationTabs } from './links';
import { DeleteApplication } from './record-controls';
import './applications.css';

export function ApplicationPage({ id }: { id: string }) {
  const { t } = useLocale();
  const query = useQuery({
    queryKey: ['application', id],
    queryFn: () => api<Application>(`applications/${id}`),
  });
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <NotFound
        title={t('Application not found')}
        href="/applications"
        action={t('Back to applications')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  return (
    <>
      <Link href="/applications">{t('← All applications')}</Link>
      <ErrorNotice error={query.error} />
      {query.data ? (
        <ApplicationDetail application={query.data} />
      ) : (
        <>
          <PageTitle title={t('Applications')} />
          {query.isPending ? (
            <p role="status">{t('Loading application…')}</p>
          ) : (
            <button className="button" onClick={() => void query.refetch()}>
              {t('Try again')}
            </button>
          )}
        </>
      )}
    </>
  );
}
const tabs = {
  overview: { title: 'Overview', content: ApplicationOverview },
  documents: { title: 'Resume and letter', content: ApplicationDocuments },
  interviews: { title: 'Interviews', content: ApplicationInterviews },
  vacancy: { title: 'Vacancy', content: ApplicationVacancy },
  history: { title: 'Notes and history', content: ApplicationHistory },
};
function ApplicationDetail({ application: a }: { application: Application }) {
  const { t, date } = useLocale();
  const wanted = useSearchParams().get('tab');
  const current = applicationTabs.find((tab) => tab === wanted) ?? 'overview';
  const Content = tabs[current].content;
  return (
    <>
      <PageTitle title={`${a.vacancySnapshot.title} – ${a.vacancySnapshot.company}`} />
      <header className="detail-heading">
        <div>
          <p className="eyebrow">{a.vacancySnapshot.company}</p>
          <h1>{a.vacancySnapshot.title}</h1>
          <p>
            {t('Created {created} · Submitted {submitted}', {
              created: date(a.createdAt),
              submitted: date(a.submittedAt),
            })}
          </p>
        </div>
        <Badge value={stage(a.status)} />
      </header>
      <Tabs
        label={t('Parts of the application')}
        current={current}
        items={applicationTabs.map((tab) => ({
          id: tab,
          title: t(tabs[tab].title),
          href: applicationHref(a.id, tab),
        }))}
      />
      <Content application={a} />
      {current === 'overview' && <DeleteApplication application={a} />}
    </>
  );
}
