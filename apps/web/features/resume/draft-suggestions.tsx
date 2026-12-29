'use client';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Draft, ResumeAnalysis } from '../../lib/resume';
import type { AiRun } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { Form } from '../../components/ui';

export function DraftSuggestions({
  draft,
  run,
  disabled,
}: {
  draft: Draft;
  run: AiRun<ResumeAnalysis>;
  disabled: boolean;
}) {
  const { t, label } = useLocale();
  const client = useQueryClient();
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['ai-run', run.task, draft.id] }),
      client.invalidateQueries({ queryKey: ['resume-draft', draft.id] }),
    ]);
  };
  return (
    <>
      <h3>{t('Extracted requirements')}</h3>
      {run.result?.requirements?.map((r) => (
        <article className="attempt-card" key={r.id}>
          <p>{r.quote}</p>
          <span className="badge">{label(r.state)}</span>
          <p className="muted">
            {r.factIds
              .map((id) => draft.profileSnapshot.facts.find((f) => f.id === id)?.title)
              .join(' · ') || t('No supporting evidence')}
          </p>
        </article>
      ))}
      {!!run.result?.requirements?.length && !run.decisions.requirements && (
        <Form
          submit={t('Add reviewed requirements')}
          disabled={disabled}
          onSubmit={() =>
            api(`operations/${run.id}/requirements`, { revision: draft.revision, reviewed: true })
          }
          onDone={() => void refresh()}
        >
          <label className="check">
            <input type="checkbox" required />
            {t('I reviewed the quoted requirements and their evidence mapping.')}
          </label>
        </Form>
      )}
      {run.result?.suggestions?.map((s) => (
        <article className="attempt-card" key={s.id}>
          <h3>{draft.profileSnapshot.facts.find((f) => f.id === s.factId)?.title}</h3>
          <p>{s.reason}</p>
          <div className="diff-grid">
            <div className="diff-before">
              <small>{t('Before')}</small>
              <p>{s.before}</p>
            </div>
            <div className="diff-after">
              <small>{t('After')}</small>
              <p>{s.after}</p>
            </div>
          </div>
          {run.decisions[s.id] ? (
            <span className="badge">
              {t(
                run.decisions[s.id].decision === 'accepted'
                  ? 'Suggestion accepted'
                  : 'Suggestion rejected',
              )}
            </span>
          ) : (
            <div className="suggestion-actions">
              <Form
                submit={t('Accept suggestion')}
                disabled={disabled}
                onSubmit={() =>
                  api(`operations/${run.id}/suggestions`, {
                    revision: draft.revision,
                    suggestionId: s.id,
                    decision: 'accepted',
                  })
                }
                onDone={() => void refresh()}
              >
                <label className="check">
                  <input type="checkbox" required />
                  {t('This wording accurately reflects my experience.')}
                </label>
              </Form>
              <Form
                submit={t('Reject suggestion')}
                disabled={disabled}
                onSubmit={() =>
                  api(`operations/${run.id}/suggestions`, {
                    revision: draft.revision,
                    suggestionId: s.id,
                    decision: 'rejected',
                  })
                }
                onDone={() => void refresh()}
              />
            </div>
          )}
        </article>
      ))}
      {!run.result?.suggestions?.length && (
        <p className="muted">{t('No wording suggestions returned.')}</p>
      )}
    </>
  );
}
