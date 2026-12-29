'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { operationTitles, type Run } from '../../lib/operations';
import type { Draft } from '../../lib/resume';
import { AiTaskStatus, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { RunDetail } from '../../components/operations/run-detail';
import { Form } from '../../components/ui';
import { DraftSuggestions } from './draft-suggestions';
import { useResumeHref } from './links';

export function DraftOperations({
  draft,
  disabled,
  publishId,
  onFailure,
}: {
  draft: Draft;
  disabled: boolean;
  publishId: string | null;
  onFailure: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const resumeHref = useResumeHref();
  const client = useQueryClient();
  const [consent, setConsent] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const runs = useQuery({
    queryKey: ['operations', draft.id],
    queryFn: () => api<Run[]>(`operations?targetId=${draft.id}`),
    refetchInterval: 2000,
  });
  const relevant = runs.data ?? [];
  const ai = useAiTask('resume.analyze', relevant.find((r) => r.kind === 'resume.analyze')?.id);
  const id = publishId ?? selected ?? ai.runId;
  const run = useQuery({
    queryKey: ['operation', id],
    queryFn: () => api<Run>(`operations/${id}`),
    enabled: !!id,
    refetchInterval: 2000,
  });
  useEffect(() => {
    if (
      publishId &&
      run.data?.id === publishId &&
      run.data.status === 'succeeded' &&
      run.data.output?.versionId
    ) {
      router.push(resumeHref(`versions/${run.data.output.versionId}`));
      void client.invalidateQueries({ queryKey: ['resumes'] });
      void client.invalidateQueries({ queryKey: ['resume-drafts'] });
      void client.invalidateQueries({ queryKey: ['resume-draft', draft.id] });
    } else if (publishId && run.data?.id === publishId && run.data.status === 'failed') {
      setSelected(publishId);
      onFailure();
    }
  }, [publishId, run.data, router, resumeHref, onFailure, client, draft.id]);
  return (
    <section className="panel stack">
      <h2>{t('Background tasks and AI suggestions')}</h2>
      {ai.state === 'ready' && (
        <>
          <p className="muted">{t('AI suggests changes. You decide what enters the draft.')}</p>
          <Form
            submit={t('Analyze saved draft')}
            disabled={disabled}
            onSubmit={async () => {
              const started = await ai.start(`resume-drafts/${draft.id}/analyze`, {
                revision: draft.revision,
                consent: true,
              });
              setSelected(started.id);
              await client.invalidateQueries({ queryKey: ['operations'] });
            }}
          >
            <label className="check">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {t(
                'Send this vacancy and approved resume facts to the configured AI provider. Contact details are omitted.',
              )}
            </label>
          </Form>
        </>
      )}
      <AiTaskStatus
        ai={ai}
        manual={t(
          'You can add requirements and edit the wording above yourself, then review and publish the PDF.',
        )}
      />
      {disabled && (
        <p className="muted">{t('Save changes before running or accepting analysis.')}</p>
      )}
      {relevant.map((r) => (
        <button
          type="button"
          className="operation-row"
          key={r.id}
          onClick={() => {
            setSelected(r.id);
            if (r.kind === 'resume.analyze') ai.open(r.id);
          }}
        >
          <span>{t(operationTitles[r.kind])}</span>
          <span className={`badge operation-${r.status}`}>{t(r.status)}</span>
        </button>
      ))}
      {id && id !== ai.runId && (
        <RunDetail id={id} versionHref={(version) => resumeHref(`versions/${version}`)} />
      )}
      {run.data?.kind === 'resume.analyze' && run.data.status === 'succeeded' && (
        <DraftSuggestions draft={draft} run={run.data} disabled={disabled} />
      )}
    </section>
  );
}
