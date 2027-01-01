'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { FileCheck2, FileText, Plus } from 'lucide-react';
import { api, type Resume } from '../../lib/api';
import type { DraftSummary } from '../../lib/resume';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty, ErrorNotice, Field, Form } from '../../components/ui';
import { CreateDraftDialog } from './create-draft-dialog';
import { ReturnToApplication, useResumeHref } from './links';
import './resume.css';

export function ResumePage() {
  const { t } = useLocale();
  const params = useSearchParams();
  const resumeHref = useResumeHref();
  const [creating, setCreating] = useState(params.get('create') === 'true');
  const close = () => {
    setCreating(false);
    // A reload must not open the window again.
    history.replaceState(null, '', resumeHref());
  };
  return (
    <>
      <div className="back-links">
        <ReturnToApplication />
      </div>
      <PageHeader title={t('Resume')} subtitle={t('Keep a record of exactly what you sent.')}>
        <button className="button primary" onClick={() => setCreating(true)}>
          <Plus size={17} />
          {t('Create tailored resume')}
        </button>
      </PageHeader>
      <TailoredResumes />
      <ResumeFiles />
      {creating && <CreateDraftDialog vacancyId={params.get('vacancy') ?? ''} onClose={close} />}
    </>
  );
}
function TailoredResumes() {
  const { t, date } = useLocale();
  const resumeHref = useResumeHref();
  const drafts = useQuery({
    queryKey: ['resume-drafts'],
    queryFn: () => api<DraftSummary[]>('resume-drafts'),
  });
  return (
    <section className="panel">
      <h2>{t('Tailored resumes')}</h2>
      <p className="muted">{t('Approved facts → vacancy requirements → review → published PDF')}</p>
      <ErrorNotice error={drafts.error} />
      {drafts.isPending && <p role="status">{t('Loading resumes…')}</p>}
      <div className="cards-grid">
        {drafts.data?.map((draft) => (
          <article className="editor-block" key={draft.id}>
            <FileCheck2 size={24} className="accent" aria-hidden="true" />
            <h3>{draft.name}</h3>
            <small className="muted">{date(draft.updatedAt)}</small>
            <p>{t('Published versions: {count}', { count: draft.versions.length })}</p>
            <div className="button-row">
              <Link className="button" href={resumeHref(`drafts/${draft.id}`)}>
                {t('Edit draft')}
              </Link>
              {draft.versions[0] && (
                <Link href={resumeHref(`versions/${draft.versions[0].id}`)}>
                  {t('View published version')}
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
      {drafts.data && !drafts.data.length && (
        <Empty title={t('Your experience, tailored honestly')}>
          {t('Start with approved profile facts, then create a resume for a saved vacancy.')}
        </Empty>
      )}
    </section>
  );
}
function ResumeFiles() {
  const { t } = useLocale();
  const resumeHref = useResumeHref();
  const refresh = useRefresh();
  const resumes = useQuery({
    queryKey: ['resumes'],
    queryFn: () => api<Resume[]>('resumes'),
  });
  return (
    <section className="panel">
      <h2>{t('Your resume library')}</h2>
      <p className="muted">
        {t('Upload an existing PDF. Each file is immutable and can be pinned to an application.')}{' '}
        {t('To take facts from a PDF, load it in the profile:')}{' '}
        <Link href={resumeHref('profile')}>{t('Open profile')}</Link>
      </p>
      <Form
        submit={t('Upload PDF')}
        onSubmit={(data) => api('resumes', data)}
        onDone={() => void refresh()}
      >
        <Field label={t('Resume PDF (up to 5 MB)')}>
          <input type="file" name="file" accept="application/pdf" required />
        </Field>
      </Form>
      <ErrorNotice error={resumes.error} />
      {resumes.isPending && <p role="status">{t('Loading resumes…')}</p>}
      <div className="cards-grid">
        {resumes.data?.map((resume) => (
          <article className="editor-block" key={resume.id}>
            <FileText size={24} className="accent" aria-hidden="true" />
            <h3>{resume.name}</h3>
            <p className="muted">
              {t('{size} KB · Original document', { size: Math.ceil(resume.size / 1024) })}
            </p>
            <a href={`/api/v1/resumes/${resume.id}/download`} className="button" download>
              {t('Download PDF ↓')}
            </a>
          </article>
        ))}
      </div>
    </section>
  );
}
