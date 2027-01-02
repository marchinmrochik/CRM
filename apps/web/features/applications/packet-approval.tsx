'use client';
import { useState } from 'react';
import { api, type Application } from '../../lib/api';
import type { Draft, FactIssue } from '../../lib/resume';
import type { Locale } from '../../lib/translations';
import { useRefresh } from '../../components/actions';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { LetterWarnings, type LetterIssue, type LetterSuggestion } from './cover-letter';

type Reply =
  { saved: true } | { saved: false; issues: { resume: FactIssue[]; letter: LetterIssue[] } };

/** The letter and one approval for everything. The PDF is made and attached after it. */
export function PacketApproval({
  application: a,
  draft,
  changes,
}: {
  application: Application;
  draft: Draft;
  /** Accepted changes of the proposal. Without them the saved draft is approved. */
  changes?: () => Pick<Draft, 'content' | 'requirements'>;
}) {
  const { t, locale } = useLocale();
  const refresh = useRefresh();
  const ai = useAiTask<LetterSuggestion>('letter.draft', a.id);
  const suggestion = ai.run?.result?.revision === a.revision ? ai.run.result : null;
  const [own, setOwn] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Locale | null>(null);
  const [approved, setApproved] = useState(false);
  const [issues, setIssues] = useState<{ resume: FactIssue[]; letter: LetterIssue[] } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(own !== null && !busy);
  const text = own ?? a.coverLetter ?? suggestion?.text ?? '';
  const language = chosen ?? a.letterLanguage ?? suggestion?.language ?? locale;
  const warnings = issues?.letter ?? (own === null ? (suggestion?.issues ?? []) : []);
  // A letter that waits for the limit does not hold up the resume.
  const writing = isActiveRun(ai.run) && !ai.run?.waitsUntil;
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const reply = await api<Reply>(`applications/${a.id}/packet/approve`, {
        revision: a.revision,
        draft: { id: draft.id, revision: draft.revision, ...changes?.() },
        letter: text.trim() ? { text, language } : null,
        // Warnings that stayed on the screen were read before this click.
        confirmed: !!warnings.length,
        approved: true,
      });
      if (reply.saved) await refresh();
      else {
        setIssues(reply.issues);
        setApproved(false);
      }
    } catch (error) {
      setError(error instanceof Error ? error : new Error('Request failed.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="packet-approval">
      <h3>{t('Cover letter')}</h3>
      <AiTaskStatus ai={ai} manual={t('You can write your letter here without AI.')} />
      <Field label={t('Letter text')}>
        <textarea
          lang={language}
          rows={8}
          maxLength={4000}
          value={text}
          disabled={busy || writing}
          placeholder={t('Leave it empty if no letter is needed.')}
          onChange={(event) => {
            setOwn(event.target.value);
            setIssues(null);
          }}
        />
      </Field>
      <Field label={t('Letter language')}>
        <select
          value={language}
          disabled={busy || writing}
          onChange={(event) => setChosen(event.target.value as Locale)}
        >
          <option value="en">English</option>
          <option value="ru">Русский</option>
        </select>
      </Field>
      <LetterWarnings issues={warnings} />
      <LetterWarnings
        issues={issues?.resume ?? []}
        title="The resume names facts that your profile does not confirm. Change the wording above or confirm them in the profile."
      />
      <ErrorNotice error={error} />
      <label className="check">
        <input
          type="checkbox"
          checked={approved}
          disabled={busy}
          onChange={(event) => setApproved(event.target.checked)}
        />
        {t('I checked the resume and the letter: everything in them is true.')}
      </label>
      <div className="button-row">
        <button
          type="button"
          className="button primary"
          disabled={busy || !approved || writing}
          onClick={() => void approve()}
        >
          {t(busy ? 'Saving…' : 'Approve and make the PDF')}
        </button>
      </div>
    </div>
  );
}
