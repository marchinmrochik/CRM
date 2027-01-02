'use client';
import Link from 'next/link';
import type { Application } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { CoverLetter } from './cover-letter';
import { PacketReady } from './packet-ready';
import { PacketReview } from './packet-review';
import { PacketStart } from './packet-start';
import { ReferralHint } from './referral-hint';

/** The way from a saved vacancy to a sent application: prepare, review once, send. */
export function ApplicationDocuments({ application: a }: { application: Application }) {
  const { t } = useLocale();
  if (a.submittedAt || a.status !== 'draft') return <SentDocuments application={a} />;
  const review = a.draftId && <PacketReview application={a} draftId={a.draftId} />;
  return (
    <>
      {!a.resume && !review && <PacketStart application={a} />}
      {a.resume && <PacketReady application={a} />}
      {a.resume && review ? (
        <details className="packet-again">
          <summary>{t('Change the resume or prepare it again')}</summary>
          {review}
        </details>
      ) : (
        review
      )}
      <ReferralHint application={a} />
    </>
  );
}
function SentDocuments({ application: a }: { application: Application }) {
  const { t } = useLocale();
  return (
    <>
      <section className="panel">
        <h2>{t('Submitted document')}</h2>
        {a.resume ? <ResumeFile resume={a.resume} /> : <p>{t('Submitted without a resume.')}</p>}
      </section>
      <CoverLetter application={a} />
    </>
  );
}
export function ResumeFile({ resume }: { resume: NonNullable<Application['resume']> }) {
  const { t } = useLocale();
  return (
    <>
      <p>
        <a className="document" href={`/api/v1/resumes/${resume.id}/download`} download>
          {resume.name} ↓
        </a>
      </p>
      {resume.version && (
        <p>
          <Link href={`/resume/versions/${resume.version.id}`}>
            {t('Published version {number}', { number: resume.version.number })}
          </Link>
        </p>
      )}
    </>
  );
}
