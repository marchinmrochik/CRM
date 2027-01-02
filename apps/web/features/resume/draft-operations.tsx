'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { operationTitles, type Run } from '../../lib/operations';
import type { Draft } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { RunDetail } from '../../components/operations/run-detail';
import { applicationHref } from '../applications/links';
import { useResumeHref, useSourceApplication } from './links';

/** Work in the background for this draft. A finished PDF opens by itself. */
export function DraftOperations({
  draft,
  publishId,
  onFailure,
}: {
  draft: Draft;
  publishId: string | null;
  onFailure: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const resumeHref = useResumeHref();
  const application = useSourceApplication();
  const client = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const runs = useQuery({
    queryKey: ['operations', draft.id],
    queryFn: () => api<Run[]>(`operations?targetId=${draft.id}`),
    refetchInterval: 2000,
  });
  const id = publishId ?? selected;
  const run = useQuery({
    queryKey: ['operation', id],
    queryFn: () => api<Run>(`operations/${id}`),
    enabled: !!id,
    refetchInterval: 2000,
  });
  useEffect(() => {
    if (!publishId || run.data?.id !== publishId) return;
    if (run.data.status === 'succeeded' && run.data.output?.versionId) {
      // The PDF made for an application is attached to it already.
      router.push(
        application
          ? applicationHref(application, 'documents')
          : resumeHref(`versions/${run.data.output.versionId}`),
      );
      for (const key of ['resumes', 'resume-drafts', 'application', 'applications'])
        void client.invalidateQueries({ queryKey: [key] });
      void client.invalidateQueries({ queryKey: ['resume-draft', draft.id] });
    } else if (run.data.status === 'failed') {
      setSelected(publishId);
      onFailure();
    }
  }, [publishId, run.data, router, resumeHref, application, onFailure, client, draft.id]);
  if (!runs.data?.length && !id) return null;
  return (
    <details className="panel" open={!!id}>
      <summary>{t('Work in the background')}</summary>
      {runs.data?.map((item) => (
        <button
          type="button"
          className="operation-row"
          key={item.id}
          onClick={() => setSelected(item.id)}
        >
          <span>{t(operationTitles[item.kind])}</span>
          <span className={`badge operation-${item.status}`}>{t(item.status)}</span>
        </button>
      ))}
      {id && <RunDetail id={id} versionHref={(version) => resumeHref(`versions/${version}`)} />}
    </details>
  );
}
