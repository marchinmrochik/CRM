'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { api, type Resume } from '../../lib/api';
import { useAiState } from '../../components/ai-task';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { useRefresh } from '../../components/actions';
import { Dialog, Field, FormActions } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { readCapture } from '../../lib/capture';
import { ChannelSelect } from './channel';
import { languageOf, preparePacket } from './packet';
import { PreparationNote } from './packet-start';
import { useCaption, VacancyFields } from './quick-entry-fields';
import { initialDraft as empty, manualEdit, VacancySuggestions } from './vacancy-suggestions';
import { applicationHref } from './links';
const now = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
type Result = { duplicate: true } | { duplicate: false; id: string };

const event = 'jobhunt:quick-add';
/** Opens the window from any page. */
export const quickAdd = () => void dispatchEvent(new Event(event));

export function QuickEntry() {
  const { t } = useLocale();
  const router = useRouter();
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [saved, setSaved] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = Object.keys(empty)
    .filter((key) => !['targetId', 'started', 'lastRun', 'suggested', 'manual'].includes(key))
    .some((k) => draft[k as keyof typeof empty] !== empty[k as keyof typeof empty]);
  useUnsavedChanges(dirty);
  const caption = useCaption(draft);
  const withAi = useAiState('resume.tailor', open) === 'ready';
  const resumes = useQuery({
    queryKey: ['resumes'],
    queryFn: () => api<Resume[]>('resumes'),
    enabled: open && draft.applied,
  });
  const change = (values: Partial<typeof empty>) => {
    const targetId =
      values.description !== undefined && draft.started ? crypto.randomUUID() : draft.targetId;
    setDraft((old) => manualEdit(old, values, targetId));
    setDuplicate(false);
    setError(null);
  };
  const save = async (prepare: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { title, company, url, description, applied, date, resume } = draft;
      const result = await api<Result>('applications/quick', {
        title,
        company,
        url,
        description,
        location: draft.location.trim() || 'Unknown',
        stack: draft.stack,
        level: draft.level,
        workMode: draft.workMode,
        stopConditions: draft.stopConditions,
        channel: draft.channel || null,
        salary: draft.amount
          ? { amount: draft.amount, currency: draft.currency, period: draft.period }
          : null,
        allowRepeat: duplicate,
        submission: applied
          ? {
              submittedAt: new Date(date).toISOString(),
              resumeId: resume === 'none' ? null : resume,
            }
          : null,
      });
      if (result.duplicate) {
        setDuplicate(true);
        return;
      }
      setDraft(empty);
      setDuplicate(false);
      if (prepare && !applied) {
        // Whatever stops the preparation is explained on the page that opens now.
        await preparePacket(result.id, {
          revision: 0,
          language: languageOf(description),
          consent: withAi,
        }).catch(() => null);
        setOpen(false);
        router.push(applicationHref(result.id, 'documents'));
      } else setSaved(result.id);
      void refresh();
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const start = () => {
      setDraft((old) => (old.targetId ? old : { ...old, targetId: crypto.randomUUID() }));
      setOpen(true);
    };
    const capture = () => {
      const captured = readCapture(location.hash);
      if (!captured) return;
      // A reload must not bring the same vacancy again.
      history.replaceState(null, '', location.pathname + location.search);
      setDraft({ ...manualEdit(empty, captured, ''), targetId: crypto.randomUUID() });
      setSaved('');
      setOpen(true);
    };
    capture();
    addEventListener(event, start);
    addEventListener('hashchange', capture);
    return () => {
      removeEventListener(event, start);
      removeEventListener('hashchange', capture);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="button primary quick-entry"
        aria-label={t('Quick add')}
        title={t('Quick add')}
        onClick={quickAdd}
      >
        <Plus size={18} aria-hidden="true" />
        <span>{t('Quick add')}</span>
        {dirty && <strong aria-hidden="true">•</strong>}
      </button>
      {open && (
        <Dialog
          title={t(saved ? 'Application saved' : 'Quick add')}
          onClose={() => {
            if (!busy) {
              setOpen(false);
              setSaved('');
            }
          }}
        >
          {saved ? (
            <Link
              className="button primary"
              href={applicationHref(saved)}
              onClick={() => {
                setOpen(false);
                setSaved('');
              }}
            >
              {t('Open application')}
            </Link>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const { submitter } = event.nativeEvent as SubmitEvent;
                void save(submitter?.getAttribute('value') !== 'later');
              }}
            >
              <fieldset disabled={busy}>
                <Field label={t('Vacancy link (if there is one)')}>
                  <input
                    name="url"
                    type="url"
                    maxLength={2048}
                    value={draft.url}
                    onChange={(e) => change({ url: e.target.value })}
                  />
                </Field>
                <Field label={t('Full job description')}>
                  <textarea
                    name="description"
                    rows={5}
                    maxLength={60000}
                    required
                    value={draft.description}
                    onChange={(e) => change({ description: e.target.value })}
                  />
                </Field>
                <p className="muted">
                  <Link href="/settings/browser" onClick={() => setOpen(false)}>
                    {t('Save vacancies from their pages with one click')}
                  </Link>
                </p>
                <VacancySuggestions draft={draft} update={setDraft} />
                <div className="form-row">
                  <Field label={caption('title', 'Role title')}>
                    <input
                      name="title"
                      required
                      maxLength={200}
                      value={draft.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </Field>
                  <Field label={caption('company', 'Company name')}>
                    <input
                      name="company"
                      required
                      maxLength={200}
                      value={draft.company}
                      onChange={(e) => change({ company: e.target.value })}
                    />
                  </Field>
                </div>
                <VacancyFields draft={draft} change={change} />
                <Field label={t('How you reached them')}>
                  <ChannelSelect
                    name="channel"
                    value={draft.channel}
                    onChange={(e) => change({ channel: e.target.value })}
                  />
                </Field>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.applied}
                    onChange={(e) =>
                      change({ applied: e.target.checked, date: draft.date || now() })
                    }
                  />
                  {t('Already applied')}
                </label>
                {draft.applied && (
                  <>
                    <Field label={t('Submission date (for Applied)')}>
                      <input
                        type="datetime-local"
                        required
                        value={draft.date}
                        onChange={(e) => change({ date: e.target.value })}
                      />
                    </Field>
                    <Field label={t('Resume actually sent')}>
                      <select
                        required
                        value={draft.resume}
                        onChange={(e) => change({ resume: e.target.value })}
                      >
                        <option value="">{t('Select a resume')}</option>
                        <option value="none">{t('No resume was used for this application')}</option>
                        {resumes.data?.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                            {r.version ? ' · ' + r.version.number : ''}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {resumes.isPending && <p role="status">{t('Loading…')}</p>}
                  </>
                )}
                {duplicate && (
                  <p role="alert">
                    {t('This link or company and role already exists. Save again to keep both.')}
                  </p>
                )}
                {withAi && !draft.applied && <PreparationNote />}
                <FormActions error={error ?? resumes.error}>
                  <button type="submit" className="button primary">
                    {t(
                      busy
                        ? 'Saving…'
                        : draft.applied
                          ? 'Save application'
                          : withAi
                            ? 'Save and prepare with AI'
                            : 'Save and prepare',
                    )}
                  </button>
                  {!draft.applied && (
                    <button type="submit" value="later" className="button">
                      {t('Save for later')}
                    </button>
                  )}
                  {dirty && (
                    <button
                      type="button"
                      className="button"
                      onClick={async () => {
                        const text = t('Discard this draft?');
                        if (await ask({ text, action: t('Discard draft'), danger: true })) {
                          setDraft(empty);
                          setDuplicate(false);
                          setError(null);
                          setOpen(false);
                        }
                      }}
                    >
                      {t('Discard draft')}
                    </button>
                  )}
                </FormActions>
              </fieldset>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
