'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { api, type Resume } from '../../lib/api';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { useRefresh } from '../../components/actions';
import { Dialog, Field, FormActions } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { ChannelSelect } from './channel';
import { CurrencyOptions } from './currency-options';
import {
  initialDraft as empty,
  manualEdit,
  optionalFields,
  VacancySuggestions,
} from './vacancy-suggestions';
const now = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
type Result = { duplicate: true } | { duplicate: false; id: string };

const event = 'jobhunt:quick-add';
/** Opens the window from any page. */
export const quickAdd = () => void dispatchEvent(new Event(event));

export function QuickEntry() {
  const { t, label } = useLocale();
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
  const caption = (name: string, text: string) =>
    t(text) + (draft.suggested.has(name) ? ' · ' + t('Suggested by AI') : '');
  const input = (key: keyof typeof optionalFields) => ({
    name: key,
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      change({ [key]: e.target.value }),
  });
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
  useEffect(() => {
    const start = () => {
      setDraft((old) => (old.targetId ? old : { ...old, targetId: crypto.randomUUID() }));
      setOpen(true);
    };
    addEventListener(event, start);
    return () => removeEventListener(event, start);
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
                <details
                  open={
                    !!draft.lastRun || Object.keys(optionalFields).some((k) => draft.manual.has(k))
                  }
                >
                  <summary>{t('Vacancy details')}</summary>
                  <div className="form-row">
                    <Field label={caption('location', 'Location / region')}>
                      <input {...input('location')} maxLength={5000} />
                    </Field>
                    <Field label={caption('workMode', 'Work mode')}>
                      <select {...input('workMode')}>
                        {['unknown', 'remote', 'hybrid', 'office'].map((key) => (
                          <option key={key} value={key}>
                            {label(key)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <div className="form-row">
                    <Field label={caption('level', 'Job level')}>
                      <input {...input('level')} maxLength={200} />
                    </Field>
                    <Field label={caption('stack', 'Technology stack')}>
                      <input {...input('stack')} maxLength={10000} />
                    </Field>
                  </div>
                  <Field label={caption('stopConditions', 'Mandatory conditions')}>
                    <textarea {...input('stopConditions')} maxLength={10000} rows={2} />
                  </Field>
                  <div className="form-row salary">
                    <Field label={caption('amount', 'Salary amount')}>
                      <input
                        {...input('amount')}
                        type="number"
                        step="0.01"
                        min="0.01"
                        max="999999999999.99"
                        required={!!(draft.currency || draft.period)}
                      />
                    </Field>
                    <Field label={caption('currency', 'Currency code')}>
                      <select {...input('currency')} required={!!draft.amount}>
                        <option value="">—</option>
                        <CurrencyOptions current={draft.currency} />
                      </select>
                    </Field>
                    <Field label={caption('period', 'Pay period')}>
                      <select {...input('period')} required={!!draft.amount}>
                        <option value="">—</option>
                        {['hour', 'day', 'week', 'month', 'year'].map((key) => (
                          <option key={key} value={key}>
                            {label(key)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </details>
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
                  <p role="alert">{t('This link or company and role already exists.')}</p>
                )}
                <FormActions error={error ?? resumes.error}>
                  <button type="submit" className="button primary">
                    {t(busy ? 'Saving…' : duplicate ? 'Save anyway' : 'Save application')}
                  </button>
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
