'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Draft, Version } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Form } from '../../components/ui';
import { PdfReport } from './pdf-report';
import { ChangeList } from './change-list';
import { useResumeHref } from './links';
import { RecordPage } from './record-page';
import { ResumePreview } from './resume-preview';

export function VersionPage({ id }: { id: string }) {
  const { t } = useLocale();
  const query = useQuery({
    queryKey: ['resume-version', id],
    queryFn: () => api<Version>(`resume-versions/${id}`),
  });
  return (
    <RecordPage
      query={query}
      loading={t('Loading resume version…')}
      missing={t('Resume version not found')}
    >
      {(version) => <PublishedVersion version={version} />}
    </RecordPage>
  );
}
function PublishedVersion({ version: v }: { version: Version }) {
  const { t, date, label } = useLocale();
  const client = useQueryClient();
  const router = useRouter();
  const resumeHref = useResumeHref();
  return (
    <>
      <PageHeader
        title={`${v.name} · ${t('Version {number}', { number: v.number })}`}
        subtitle={`${date(v.createdAt)} · ${v.vacancySnapshot.company}`}
      >
        <a className="button primary" href={`/api/v1/resumes/${v.artifactId}/download`} download>
          {t('Download PDF ↓')}
        </a>
      </PageHeader>
      <PdfReport version={v} />
      <section className="panel">
        <p className="eyebrow">{t('Immutable published version')}</p>
        <p>{t('Select this PDF when marking an application as submitted.')}</p>
        <Form
          submit={t('Create draft from this version')}
          onSubmit={async () => {
            const d = await api<Draft>(`resume-versions/${v.id}/fork`, {});
            await client.invalidateQueries({ queryKey: ['resume-drafts'] });
            router.push(resumeHref(`drafts/${d.id}`));
          }}
        >
          <p className="muted">
            {t('A new draft keeps the version history and uses currently approved facts.')}
          </p>
        </Form>
        {v.parentVersionId && (
          <p className="muted">
            {t('Parent version')}:{' '}
            <Link href={resumeHref(`versions/${v.parentVersionId}`)}>{t('View version')}</Link>
          </p>
        )}
      </section>
      <div className="resume-version-grid">
        <ResumePreview profile={v.profileSnapshot} content={v.content} />
        <section className="panel">
          <h2>{t('Accepted changes')}</h2>
          <ChangeList changes={v.acceptedDiff} />
          <h2>{t('Requirement coverage')}</h2>
          {v.requirements.map((r) => (
            <div className="requirement-review" key={r.id}>
              <p>{r.quote}</p>
              <span className={`evidence-status evidence-${r.state}`}>{label(r.state)}</span>
            </div>
          ))}
          <p className="muted">{t('Stored PDF checksum')}</p>
          <code className="checksum">{v.artifact.checksum}</code>
        </section>
      </div>
    </>
  );
}
