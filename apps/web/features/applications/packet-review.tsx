'use client';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api, type Application } from '../../lib/api';
import type { Run } from '../../lib/operations';
import type { Draft } from '../../lib/resume';
import { useRefresh } from '../../components/actions';
import { isActiveRun, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { DraftProposal } from '../resume/draft-proposal';
import { ResumePreview } from '../resume/resume-preview';
import '../resume/resume.css';
import { PacketApproval } from './packet-approval';

const working = ['queued', 'running', 'retrying'];

/** One review of everything that was prepared, by AI or by hand. */
export function PacketReview({
  application: a,
  draftId,
}: {
  application: Application;
  draftId: string;
}) {
  const { t } = useLocale();
  const refresh = useRefresh();
  const query = useQuery({
    queryKey: ['resume-draft', draftId],
    queryFn: () => api<Draft>(`resume-drafts/${draftId}`),
  });
  const runs = useQuery({
    queryKey: ['operations', draftId],
    queryFn: () => api<Run[]>(`operations?targetId=${draftId}`),
    refetchInterval: 2000,
  });
  const proposal = useAiTask('resume.tailor', draftId);
  const publishing = runs.data?.find((run) => run.kind === 'pdf_publish');
  const busy = !!publishing && working.includes(publishing.status);
  const waited = useRef(false);
  useEffect(() => {
    // The finished PDF attaches itself, so the page only has to look again.
    if (waited.current && !busy) void refresh();
    waited.current = busy;
  }, [busy, refresh]);
  const draft = query.data;
  const editor = `/resume/drafts/${draftId}?application=${a.id}`;
  if (!draft)
    return query.error ? (
      <ErrorNotice error={query.error} />
    ) : (
      <p role="status">{t('Loading resume draft…')}</p>
    );
  if (busy)
    return (
      <section className="panel">
        <p role="status">{t('The PDF is being made and will be attached by itself.')}</p>
      </section>
    );
  const suggested = (proposal.run?.result as { revision: number } | null)?.revision;
  const reviewing = suggested === draft.revision;
  const waiting = isActiveRun(proposal.run) && !proposal.run?.waitsUntil;
  const approval = (changes?: () => Pick<Draft, 'content' | 'requirements'>) => (
    <PacketApproval application={a} draft={draft} changes={changes} />
  );
  return (
    <>
      {publishing?.status === 'failed' && (
        <p className="info-banner" role="alert">
          {t(publishing.errorReason ?? 'Request failed.')}
        </p>
      )}
      {draft.updates ? (
        <section className="panel">
          <p>{t('Your profile changed after this draft. Look at the differences first.')}</p>
          <Link className="button" href={editor}>
            {t('Open the draft')}
          </Link>
        </section>
      ) : (
        <>
          <DraftProposal key={draft.revision} draft={draft} disabled={false} finish={approval} />
          {!reviewing && !waiting && (
            <section className="panel">
              <h2>{t('Resume for this vacancy')}</h2>
              <p>
                <Link href={editor}>{t('Edit the draft')}</Link>
              </p>
              <details>
                <summary>{t('Document preview')}</summary>
                <ResumePreview profile={draft.profileSnapshot} content={draft.content} />
              </details>
              {approval()}
            </section>
          )}
        </>
      )}
    </>
  );
}
