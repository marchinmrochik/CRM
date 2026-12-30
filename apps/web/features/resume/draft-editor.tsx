'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Draft } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Form } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { ProfileUpdates } from './profile-updates';
import { FactIssues } from './fact-issues';
import { DraftProposal } from './draft-proposal';
import { DraftContent } from './draft-content';
import { DraftOperations } from './draft-operations';
import { DraftRequirements } from './draft-requirements';
import { DraftReview } from './draft-review';
import { useResumeHref } from './links';

export function DraftEditor({ draft }: { draft: Draft }) {
  const { t, date } = useLocale();
  const client = useQueryClient();
  const resumeHref = useResumeHref();
  const [name, setName] = useState(draft.name);
  const [content, setContent] = useState(draft.content);
  const [requirements, setRequirements] = useState(draft.requirements);
  const [review, setReview] = useState(false);
  const [publishId, setPublishId] = useState<string | null>(null);
  const dirty =
    name !== draft.name ||
    JSON.stringify(content) !== JSON.stringify(draft.content) ||
    JSON.stringify(requirements) !== JSON.stringify(draft.requirements);
  useUnsavedChanges(dirty);
  const facts = draft.profileSnapshot.facts.filter((f) => f.approved);
  return (
    <>
      <PageHeader
        title={draft.name}
        subtitle={`${draft.vacancySnapshot.company} · ${draft.vacancySnapshot.title}`}
      >
        <span className="badge">{t('Revision {number}', { number: draft.revision })}</span>
      </PageHeader>
      <div className="info-banner">
        {t(
          'Reword confirmed experience; never add experience you do not have. Publication requires your approval.',
        )}
      </div>
      <ProfileUpdates draft={draft} disabled={dirty || !!publishId} />
      <FactIssues issues={draft.issues} draft={draft} />
      {!draft.updates && <DraftProposal draft={draft} disabled={dirty || !!publishId} />}
      <Form
        submit={t('Save draft')}
        disabled={!!publishId}
        onSubmit={() =>
          api<Draft>(
            `resume-drafts/${draft.id}`,
            { revision: draft.revision, name, content, requirements },
            'PATCH',
          )
        }
        onDone={() => {
          void client.invalidateQueries({ queryKey: ['resume-draft', draft.id] });
          void client.invalidateQueries({ queryKey: ['resume-drafts'] });
        }}
      >
        <div className="resume-editor-grid">
          <div className="stack">
            <DraftContent
              name={name}
              onName={setName}
              content={content}
              onContent={setContent}
              facts={facts}
            />
          </div>
          <div className="stack">
            <section className="panel">
              <h2>{t('Captured vacancy')}</h2>
              <p className="description vacancy-capture">{draft.vacancySnapshot.description}</p>
            </section>
            <DraftRequirements
              requirements={requirements}
              facts={facts}
              onChange={setRequirements}
            />
          </div>
        </div>
      </Form>
      <div className="review-bar">
        <span className="muted">
          {dirty
            ? t('Save your changes before review.')
            : draft.updates
              ? t('Profile changed. Review the updates in this draft.')
              : draft.issues?.length
                ? t('Resolve unverified facts before publishing.')
                : t('All changes saved. Ready for manual review.')}
        </span>
        <button
          className="button primary"
          disabled={dirty || !!publishId || !!draft.updates || !!draft.issues?.length}
          onClick={() => setReview(true)}
        >
          {t('Review and publish')}
        </button>
      </div>
      <DraftOperations
        draft={draft}
        disabled={dirty || !!publishId || !!draft.updates}
        publishId={publishId}
        onFailure={() => setPublishId(null)}
      />
      {draft.versions.length > 0 && (
        <section className="panel">
          <h2>{t('Published versions')}</h2>
          {draft.versions.map((v) => (
            <div className="item-row" key={v.id}>
              <span>
                {t('Version {number}', { number: v.number })} · {date(v.createdAt)}
              </span>
              <Link href={resumeHref(`versions/${v.id}`)}>{t('View version')}</Link>
            </div>
          ))}
        </section>
      )}
      {review && (
        <DraftReview draft={draft} onClose={() => setReview(false)} onPublish={setPublishId} />
      )}
    </>
  );
}
