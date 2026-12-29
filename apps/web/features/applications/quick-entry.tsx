'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { api, type Resume } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { useRefresh } from '../../components/actions';
import { Dialog, ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';

const empty = {
  title: '',
  company: '',
  description: '',
  url: '',
  applied: false,
  date: '',
  resume: '',
};
const now = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
type Result = { duplicate: true } | { duplicate: false; id: string };

export function QuickEntry() {
  const { t } = useLocale();
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [saved, setSaved] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = Object.keys(empty).some(
    (k) => draft[k as keyof typeof empty] !== empty[k as keyof typeof empty],
  );
  useUnsavedChanges(dirty);
  const resumes = useQuery({
    queryKey: ['resumes'],
    queryFn: () => api<Resume[]>('resumes'),
    enabled: open && draft.applied,
  });
  const change = (values: Partial<typeof empty>) => {
    setDraft((old) => ({ ...old, ...values }));
    setDuplicate(false);
    setError(null);
  };
  const save = async () => {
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
      setSaved(result.id);
      setDraft(empty);
      setDuplicate(false);
      void refresh();
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className="button primary quick-entry"
        aria-label={t('Quick add')}
        title={t('Quick add')}
        onClick={() => setOpen(true)}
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
              href={'/applications/' + saved}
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
                void save();
              }}
            >
              <fieldset disabled={busy}>
                <Field label={t('Vacancy link')}>
                  <input
                    name="url"
                    type="url"
                    required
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
                <div className="form-row">
                  <Field label={t('Role title')}>
                    <input
                      name="title"
                      required
                      maxLength={200}
                      value={draft.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </Field>
                  <Field label={t('Company name')}>
                    <input
                      name="company"
                      required
                      maxLength={200}
                      value={draft.company}
                      onChange={(e) => change({ company: e.target.value })}
                    />
                  </Field>
                </div>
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
                    <ErrorNotice error={resumes.error} />
                  </>
                )}
                {duplicate && (
                  <p role="alert">{t('This link or company and role already exists.')}</p>
                )}
                <ErrorNotice error={error} />
                <div className="form-row">
                  <button type="submit" className="button primary">
                    {t(busy ? 'Saving…' : duplicate ? 'Save anyway' : 'Save application')}
                  </button>
                  {dirty && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        if (confirm(t('Discard this draft?'))) {
                          change(empty);
                          setOpen(false);
                        }
                      }}
                    >
                      {t('Discard draft')}
                    </button>
                  )}
                </div>
              </fieldset>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
