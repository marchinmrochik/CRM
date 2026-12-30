'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AiTaskStatus, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { api } from '../../lib/api';
import type { Draft, Requirement } from '../../lib/resume';
import { FactIssues } from './fact-issues';
type Wording = { factId: string; text: string };
type Proposal = {
  revision: number;
  headline: Wording | null;
  blocks: Wording[];
  requirements: Omit<Requirement, 'id'>[];
  issues?: Draft['issues'];
  skipped: number;
};

export function DraftProposal({ draft, disabled }: { draft: Draft; disabled: boolean }) {
  const unavailable = useSearchParams().get('proposal') === 'unavailable';
  const { t, label } = useLocale();
  const ai = useAiTask<Proposal>('resume.tailor', draft.id);
  const client = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const result = ai.run?.result;
  const current = result?.revision === draft.revision ? result : null;
  const facts = new Map(
    draft.profileSnapshot.facts.filter((f) => f.approved).map((f) => [f.id, f]),
  );
  const path = 'resume-drafts/' + draft.id;
  if (!unavailable && !ai.run && ai.state !== 'ready' && !ai.error) return null;
  const start = async () => {
    if (
      !confirm(
        t(
          'Send this vacancy and approved resume facts to the configured AI provider. Contact details are omitted.',
        ),
      )
    )
      return;
    await ai.start(path + '/tailor', { revision: draft.revision, consent: true });
  };
  async function apply(proposal: Proposal) {
    setSaving(true);
    setError(null);
    try {
      const blocks = proposal.blocks.map((b) => {
        const source = facts.get(b.factId)!;
        return { ...b, title: source.title, kind: source.kind, context: source.context };
      });
      const content = { headline: proposal.headline?.text ?? draft.content.headline, blocks };
      const requirements = proposal.requirements.map((r) => ({ ...r, id: crypto.randomUUID() }));
      await api(
        path,
        { name: draft.name, revision: draft.revision, content, requirements },
        'PATCH',
      );
      await client.invalidateQueries({ queryKey: ['resume-draft', draft.id] });
      await client.invalidateQueries({ queryKey: ['resume-drafts'] });
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="panel proposal">
      <div className="section-title">
        <h2>{t('Resume proposal')}</h2>
        {ai.state === 'ready' &&
          (!ai.run || ai.run.status === 'cancelled' || (result && !current)) && (
            <button
              className="button"
              type="button"
              disabled={disabled || ai.pending}
              onClick={() => void start()}
            >
              {t('Suggest a tailored resume')}
            </button>
          )}
      </div>
      {unavailable && !ai.run && (
        <p role="alert">{t('AI could not start. Your manual draft is ready.')}</p>
      )}
      <AiTaskStatus ai={ai} manual={t('You can edit the draft below by hand.')} />
      {current && (
        <>
          <p className="muted">
            {t(
              'Proposed changes are separate from the saved draft. Check the evidence before saving.',
            )}
          </p>
          {current.skipped > 0 && (
            <p role="status" className="info-banner">
              {t('Skipped invalid proposal items: {count}', { count: current.skipped })}
            </p>
          )}
          <FactIssues draft={draft} issues={current.issues} proposal />
          <div className="proposal-grid">
            <div>
              <h3>{t('Suggested resume')}</h3>
              {current.headline && (
                <p>
                  <strong>{current.headline.text}</strong>
                  <small>
                    {t('Source fact')} · {facts.get(current.headline.factId)?.title}
                  </small>
                </p>
              )}
              {current.blocks.map((b) => (
                <div key={b.factId} className="proposal-row">
                  <strong>{facts.get(b.factId)?.title}</strong>
                  <p className="description">{b.text}</p>
                  <details className="evidence-source">
                    <summary>{t('Approved source fact')}</summary>
                    <p>{facts.get(b.factId)?.context}</p>
                    <p className="description">{facts.get(b.factId)?.text}</p>
                  </details>
                </div>
              ))}
            </div>
            <div>
              <h3>{t('Requirement coverage')}</h3>
              {current.requirements.map((r) => (
                <div className="proposal-row" key={r.quote}>
                  <p>{r.quote}</p>
                  <span className={'evidence-status evidence-' + r.state}>
                    {r.state === 'unsupported' ? t('Missing evidence') : label(r.state)}
                  </span>
                  <small>
                    {r.factIds.map((id) => facts.get(id)?.title).join(' · ') ||
                      t('No supporting evidence')}
                  </small>
                </div>
              ))}
              {!current.requirements.length && <p>{t('No verified requirement quotes.')}</p>}
            </div>
          </div>
          <ErrorNotice error={error} />
          {current.blocks.length ? (
            <button
              className="button primary"
              type="button"
              disabled={disabled || saving}
              onClick={() => void apply(current)}
            >
              {t('Replace draft with proposal')}
            </button>
          ) : (
            <p>{t('No usable blocks. Continue with the original draft.')}</p>
          )}
        </>
      )}
    </section>
  );
}
