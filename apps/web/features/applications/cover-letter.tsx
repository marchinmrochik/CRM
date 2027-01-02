'use client';
import { useState } from 'react';
import { api, type Application } from '../../lib/api';
import { useRefresh } from '../../components/actions';
import { AiTaskStatus, useAiTask } from '../../components/ai-task';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { Dialog, Field, FormActions } from '../../components/ui';
import { useConfirmLeave, useUnsavedChanges } from '../../components/unsaved-changes';
import type { Locale } from '../../lib/translations';

const categories = {
  date: 'Date',
  number: 'Number',
  employer: 'Employer',
  technology: 'Technology',
  degree: 'Degree',
};
export type LetterIssue = { kind: keyof typeof categories; value: string };
export type LetterSuggestion = {
  revision: number;
  language: Locale;
  text: string;
  issues: LetterIssue[];
};

export function CoverLetter({ application }: { application: Application }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(application.coverLetter!);
      setNotice('Letter copied');
    } catch {
      setNotice('Select the saved text and copy it manually.');
    }
  }
  return (
    <section className="panel cover-letter">
      <h2>{t('Cover letter')}</h2>
      {application.coverLetter && (
        <p lang={application.letterLanguage ?? undefined} className="description">
          {application.coverLetter}
        </p>
      )}
      <div className="button-row">
        <button
          className="button"
          onClick={() => {
            setOpen(true);
            setNotice('');
          }}
        >
          {t(application.coverLetter ? 'Edit letter' : 'Write a letter')}
        </button>
        {application.coverLetter && (
          <button className="button" onClick={() => void copy()}>
            {t('Copy letter')}
          </button>
        )}
      </div>
      {notice && <p role="status">{t(notice)}</p>}
      {open && <LetterEditor application={application} close={() => setOpen(false)} />}
    </section>
  );
}

export function LetterWarnings({
  issues,
  title = 'Check these facts before saving the letter.',
}: {
  issues: LetterIssue[];
  title?: string;
}) {
  const { t } = useLocale();
  if (!issues.length) return null;
  return (
    <div role="alert" className="letter-warning">
      <strong>{t(title)}</strong>
      <ul>
        {issues.map(({ kind, value }, i) => (
          <li key={i}>
            {t(categories[kind])} · {value}
          </li>
        ))}
      </ul>
    </div>
  );
}
function LetterEditor({ application, close }: { application: Application; close: () => void }) {
  const { t, locale } = useLocale();
  const refresh = useRefresh();
  const confirmLeave = useConfirmLeave();
  const [original] = useState(application);
  const [language, setLanguage] = useState<Locale>(original.letterLanguage ?? locale);
  const [text, setText] = useState(original.coverLetter ?? '');
  const [issues, setIssues] = useState<LetterIssue[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const ai = useAiTask<LetterSuggestion>('letter.draft', original.id);
  const result = ai.run?.result;
  const current =
    result?.revision === original.revision && result.language === language ? result : null;
  const path = 'applications/' + original.id + '/letter';
  const dirty =
    text !== (original.coverLetter ?? '') ||
    (!!original.coverLetter && language !== original.letterLanguage);
  useUnsavedChanges(dirty);
  async function save(remove = false, confirmed = false) {
    if (
      remove &&
      !(await ask({
        text: t('Remove the saved cover letter?'),
        action: t('Remove letter'),
        danger: true,
      }))
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const reply = await api<{ saved: boolean; issues: LetterIssue[] }>(
        path,
        { revision: original.revision, letter: remove ? null : { language, text }, confirmed },
        'PUT',
      );
      if (!reply.saved) {
        setIssues(reply.issues);
        return;
      }
      await refresh();
      close();
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
    } finally {
      setBusy(false);
    }
  }
  async function suggest() {
    if (
      await ask({
        text: t(
          'Send the captured vacancy and confirmed profile facts to the configured AI provider to draft a letter? Contact fields and your existing letter are excluded.',
        ),
        action: t('Send to AI'),
      })
    )
      void ai.start(path + '/draft', { revision: original.revision, language, consent: true });
  }
  return (
    <Dialog
      title={t('Cover letter')}
      onClose={async () => {
        if (!busy && (await confirmLeave())) close();
      }}
    >
      <div className="letter-editor">
        <Field label={t('Letter language')}>
          <select
            value={language}
            disabled={busy}
            onChange={(e) => setLanguage(e.target.value as Locale)}
          >
            <option value="en">English</option>
            <option value="ru">Русский</option>
          </select>
        </Field>
        {ai.state === 'ready' && (
          <button className="button" disabled={busy || ai.pending} onClick={() => void suggest()}>
            {t('Suggest a letter')}
          </button>
        )}
        <AiTaskStatus ai={ai} manual={t('You can write your letter here without AI.')} />
        {current && (
          <section className="info-banner">
            <strong>{t('Suggested letter')}</strong>
            <p lang={language} className="description">
              {current.text}
            </p>
            <LetterWarnings issues={current.issues} />
            <button
              className="button"
              disabled={busy}
              onClick={async () => {
                if (
                  text.trim() &&
                  !(await ask({
                    text: t('Replace the text in the editor with this suggestion?'),
                    action: t('Replace'),
                  }))
                )
                  return;
                setText(current.text);
                setIssues(current.issues);
              }}
            >
              {t('Use this suggestion')}
            </button>
          </section>
        )}
        <Field label={t('Letter text')}>
          <textarea
            lang={language}
            value={text}
            rows={8}
            maxLength={4000}
            disabled={busy}
            onChange={(e) => {
              setText(e.target.value);
              setIssues([]);
            }}
          />
        </Field>
        <LetterWarnings issues={issues} />
        {!!issues.length && (
          <button
            type="button"
            className="button"
            disabled={busy || !text.trim()}
            onClick={() => void save(false, true)}
          >
            {t('I checked these facts, save the letter')}
          </button>
        )}
        <FormActions error={error}>
          <button
            type="button"
            className="button primary"
            disabled={busy || !text.trim() || !dirty}
            onClick={() => void save()}
          >
            {t('Save letter')}
          </button>
          {original.coverLetter && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => void save(true)}
            >
              {t('Remove letter')}
            </button>
          )}
        </FormActions>
      </div>
    </Dialog>
  );
}
