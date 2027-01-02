'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AiTaskStatus, useAiTask, type AiRun } from '../../components/ai-task';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { api } from '../../lib/api';
import { compareProposal, type Proposal } from '../../lib/proposal';
import type { Draft } from '../../lib/resume';
import { VacancyChecks } from '../../components/vacancy-checks';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { Comparison } from './change-list';

/** What the owner accepted, with the wordings that they changed. Throws when a text is empty. */
export type ProposalChanges = Pick<Draft, 'content' | 'requirements'>;

/** `finish` replaces the button that saves the draft when the proposal is a part of something bigger. */
export function DraftProposal({
  draft,
  disabled,
  finish,
}: {
  draft: Draft;
  disabled: boolean;
  finish?: (changes: () => ProposalChanges) => React.ReactNode;
}) {
  const unavailable = useSearchParams().get('proposal') === 'unavailable';
  const { t, label } = useLocale();
  const ai = useAiTask<Proposal>('resume.tailor', draft.id);
  const client = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  useUnsavedChanges(Object.keys(texts).length > 0);
  const result = ai.run?.result;
  const current = result?.revision === draft.revision ? result : null;
  const path = 'resume-drafts/' + draft.id;
  if (!unavailable && !ai.run && ai.state !== 'ready' && !ai.error) return null;
  const start = async () => {
    if (
      !(await ask({
        text: t(
          'Send this vacancy and approved resume facts to the configured AI provider. Contact details are omitted.',
        ),
        action: t('Send to AI'),
      }))
    )
      return;
    await ai.start(path + '/tailor', { revision: draft.revision, consent: true });
  };
  const facts = new Map(
    draft.profileSnapshot.facts.filter((f) => f.approved).map((f) => [f.id, f]),
  );
  const review = current && compareProposal(draft, current);
  const keys = review
    ? [...review.edits.map((e) => e.key), ...review.rows.map((_, i) => 'requirement-' + i)]
    : [];
  const decisions = ai.run?.decisions ?? {};
  // Who accepts one change wants only that one. Who only rejects wants all the others. A wording
  // that the owner has changed is wanted in both cases.
  const choosing = keys.some((key) => decisions[key]?.decision === 'accepted');
  const selected = (key: string) =>
    decisions[key] ? decisions[key].decision === 'accepted' : !choosing || key in texts;
  const accepted = (key: string) => selected(key) && (!!decisions[key] || key in texts);
  const partial = !keys.every(selected);
  const busy = disabled || saving;
  async function submit(fn: () => Promise<void>) {
    setSaving(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
    } finally {
      setSaving(false);
    }
  }
  function change(key: string, text?: string) {
    setTexts((old) => {
      const next = { ...old };
      if (text === undefined) delete next[key];
      else next[key] = text;
      return next;
    });
  }
  function choose(keys: string[], decision: 'accepted' | 'rejected') {
    const id = ai.run?.id;
    void submit(async () => {
      const decisions = await api<AiRun['decisions']>('operations/' + id + '/proposal', {
        revision: draft.revision,
        keys,
        decision,
      });
      client.setQueriesData<AiRun<Proposal> | null>(
        { queryKey: ['ai-run', 'resume.tailor', draft.id] },
        (run) => (run && run.id === id ? { ...run, decisions } : run),
      );
    });
  }
  function controls(key: string) {
    return (
      <div className="button-row review-actions">
        <button
          type="button"
          className="button"
          aria-pressed={accepted(key)}
          disabled={disabled}
          aria-disabled={busy}
          onClick={() => !busy && choose([key], 'accepted')}
        >
          {accepted(key) && <span aria-hidden="true">✓ </span>}
          {t('Accept suggestion')}
        </button>
        <button
          type="button"
          className="button"
          aria-pressed={decisions[key]?.decision === 'rejected'}
          disabled={disabled}
          aria-disabled={busy}
          onClick={() => !busy && choose([key], 'rejected')}
        >
          {decisions[key]?.decision === 'rejected' && <span aria-hidden="true">✓ </span>}
          {t('Reject suggestion')}
        </button>
      </div>
    );
  }
  function collect(): ProposalChanges {
    if (Object.entries(texts).some(([key, text]) => selected(key) && !text.trim()))
      throw new Error(t('Fill in the empty text or reject the suggestion.'));
    const changes = review!.apply(selected, texts);
    if (!changes.content.blocks.length) throw new Error(t('Keep at least one resume section.'));
    return changes;
  }
  function apply() {
    void submit(async () => {
      await api(path, { name: draft.name, revision: draft.revision, ...collect() }, 'PATCH');
      setTexts({});
      await client.invalidateQueries({ queryKey: ['resume-draft', draft.id] });
      await client.invalidateQueries({ queryKey: ['resume-drafts'] });
    });
  }
  return (
    <section className="panel proposal">
      {!current && ai.state === 'ready' && <VacancyChecks vacancy={draft.vacancySnapshot} />}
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
      {result && !current && (
        <p className="muted">
          {t('The draft has changed since the proposal. Edit any text below before publishing.')}
        </p>
      )}
      {current && review && (
        <>
          <p className="muted">
            {t(
              finish
                ? 'Nothing is saved yet. Change any text right here or reject a suggestion. Everything that stays enters the PDF after your approval below.'
                : 'Nothing is saved yet. Change any suggested text right here, accept or reject it, then save. You can edit everything again in the draft below.',
            )}
          </p>
          {current.skipped > 0 && (
            <p role="status" className="info-banner">
              {t('Skipped invalid proposal items: {count}', { count: current.skipped })}
            </p>
          )}
          {!!current.kept && (
            <p role="status" className="info-banner">
              {t('Your own wording was kept where AI added facts you did not confirm: {count}', {
                count: current.kept,
              })}
            </p>
          )}
          {keys.length > 0 && (
            <div className="button-row review-actions">
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => choose(keys, 'accepted')}
              >
                {t('Accept all changes')}
              </button>
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => choose(keys, 'rejected')}
              >
                {t('Reject all changes')}
              </button>
              <span role="status">
                {t('Changes that will be saved: {count} of {total}', {
                  count: keys.filter(selected).length,
                  total: keys.length,
                })}
              </span>
            </div>
          )}
          <div className="proposal-grid">
            <div>
              <h3>{t('Suggested resume')}</h3>
              {review.edits.map((edit) => {
                const headline = edit.key === 'headline';
                const f = facts.get(headline ? current.headline!.factId : edit.key);
                return (
                  <article key={edit.key} className="proposal-row">
                    <strong>
                      {headline ? t('Professional headline') : (f?.title ?? t('Section order'))}
                    </strong>
                    <Comparison before={edit.before} after={edit.after}>
                      {edit.text !== undefined && (
                        <ProposedText
                          name={headline ? t('Professional headline') : (f?.title ?? '')}
                          place={edit.place ?? ''}
                          limit={headline ? 160 : 2000}
                          original={edit.text}
                          value={texts[edit.key]}
                          disabled={busy}
                          onChange={(text) => change(edit.key, text)}
                        />
                      )}
                    </Comparison>
                    {!!edit.newWords?.length && (
                      <p className="muted">
                        {t('New words, check that they are true: {words}', {
                          words: edit.newWords.join(', '),
                        })}
                      </p>
                    )}
                    {f && (
                      <details className="evidence-source">
                        <summary>
                          {t('Approved source fact')} · {f.title}
                        </summary>
                        <p>{f.context}</p>
                        <p className="description">{f.text}</p>
                      </details>
                    )}
                    {controls(edit.key)}
                  </article>
                );
              })}
              {!review.edits.length && <p>{t('No wording changes from the baseline.')}</p>}
              <details className="evidence-source">
                <summary>{t('All proposed sections')}</summary>
                <p>{current.headline?.text ?? draft.content.headline}</p>
                {current.blocks.map((b) => (
                  <div key={b.factId}>
                    <strong>{facts.get(b.factId)?.title}</strong>
                    <p>{b.text}</p>
                  </div>
                ))}
              </details>
            </div>
            <div>
              <h3>{t('Requirement coverage')}</h3>
              {review.rows.map(({ before, after }, i) => (
                <article className="proposal-row" key={i}>
                  <p>{(after ?? before)!.quote}</p>
                  {before && (
                    <small>
                      {t('Before')} · {label(before.kind)} · {label(before.state)} ·{' '}
                      {before.factIds.map((id) => facts.get(id)?.title).join(' · ')}
                    </small>
                  )}
                  {after ? (
                    <>
                      <span className={'evidence-status evidence-' + after.state}>
                        {after.state === 'unsupported' ? t('Missing evidence') : label(after.state)}
                      </span>
                      <small>
                        {label(after.kind)} ·{' '}
                        {after.factIds.map((id) => facts.get(id)?.title).join(' · ') ||
                          t('No supporting evidence')}
                      </small>
                    </>
                  ) : (
                    <p>{t('Not included')}</p>
                  )}
                  {!finish && controls('requirement-' + i)}
                </article>
              ))}
              {!review.rows.length && <p>{t('No verified requirement quotes.')}</p>}
            </div>
          </div>
          <ErrorNotice error={error} />
          {finish && current.blocks.length ? (
            finish(collect)
          ) : current.blocks.length ? (
            <button
              className="button primary"
              type="button"
              disabled={busy || (partial && !keys.some(selected))}
              onClick={apply}
            >
              {partial ? t('Save accepted changes') : t('Replace draft with proposal')}
            </button>
          ) : (
            <p>{t('No usable blocks. Continue with the original draft.')}</p>
          )}
        </>
      )}
    </section>
  );
}
/** The suggested wording is a field, so it is clear that it can be changed. */
function ProposedText({
  name,
  place,
  limit,
  original,
  value,
  disabled,
  onChange,
}: {
  name: string;
  place: string;
  limit: number;
  original: string;
  value?: string;
  disabled: boolean;
  onChange: (text?: string) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      {place && <p>{place}</p>}
      <textarea
        aria-label={t('Suggested text, can be changed: {name}', { name })}
        rows={Math.min(10, Math.max(2, Math.ceil(original.length / 55)))}
        maxLength={limit}
        disabled={disabled}
        value={value ?? original}
        onChange={(event) =>
          onChange(event.target.value === original ? undefined : event.target.value)
        }
      />
      {value !== undefined && (
        <button type="button" className="text-button" onClick={() => onChange()}>
          {t('Return the text of AI')}
        </button>
      )}
    </>
  );
}
