'use client';
import { useState } from 'react';
import { api } from '../../lib/api';
import type { Fact, FactKind, ProfileContent } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { useAiTask, AiTaskStatus } from '../../components/ai-task';
import { ErrorNotice, Field } from '../../components/ui';

type Preview = {
  id: string;
  text: string;
  reviewed: string;
  contacts: Pick<ProfileContent, 'name' | 'email' | 'phone' | 'website' | 'location'>;
};
type Proposed = {
  kind: FactKind;
  title: string;
  context: string | null;
  text: string;
  company: string | null;
  start: string | null;
  end: string | null;
  current: string | null;
  bullets: string[];
};
type Result = { headline: string | null; facts: Proposed[] };
type Props = { profile: ProfileContent; change: (value: ProfileContent) => void };
function asFact(item: Proposed): Fact {
  const fact: Fact = {
    id: crypto.randomUUID(),
    kind: item.kind,
    title: item.title,
    text: item.text,
    context: item.context ?? '',
    approved: false,
  };
  if (item.kind === 'experience')
    fact.job = {
      company: item.company ?? '',
      current: !!item.current,
      start: item.start ?? '',
      end: item.end ?? '',
      details: fact.context,
      bullets: [item.text, ...item.bullets].map((text) => ({ id: crypto.randomUUID(), text })),
    };
  return fact;
}
function Proposals({ result, profile, change }: Props & { result: Result }) {
  const { t, label } = useLocale();
  const [chosen, setChosen] = useState<number[]>([]);
  const [applied, setApplied] = useState(false);
  if (applied)
    return <p role="status">{t('Added to the editor. Review the facts and save your profile.')}</p>;
  if (!result.facts.length && !result.headline)
    return <p>{t('No matching evidence found. Copy text into your profile by hand.')}</p>;
  const choose = (i: number) => (
    <input
      type="checkbox"
      checked={chosen.includes(i)}
      onChange={(e) => setChosen(e.target.checked ? [...chosen, i] : chosen.filter((n) => n !== i))}
    />
  );
  const selected = result.facts.filter((_, index) => chosen.includes(index));
  const overflow = selected.length + profile.facts.length > 60;
  return (
    <div className="import-choices">
      <h3>{t('Proposed facts')}</h3>
      {result.headline && !profile.headline && (
        <label className="check">
          {choose(-1)}
          {t('Professional headline')} · {result.headline}
        </label>
      )}
      {result.facts.map((item, index) => (
        <label className="check" key={index}>
          {choose(index)}
          <span>
            <strong>
              {label(item.kind)} · {item.title}
            </strong>
            <br />
            {[item.company, item.start, item.end, item.current, item.context]
              .filter(Boolean)
              .join(' · ')}
            <span className="import-lines">{[item.text, ...item.bullets].join('\n')}</span>
          </span>
        </label>
      ))}
      {overflow && <p role="alert">{t('Choose fewer facts. A profile holds up to 60.')}</p>}
      <button
        className="button"
        type="button"
        disabled={!chosen.length || overflow}
        onClick={() => {
          change({
            ...profile,
            headline: profile.headline || (chosen.includes(-1) ? (result.headline ?? '') : ''),
            facts: [...profile.facts, ...selected.map(asFact)],
          });
          setApplied(true);
        }}
      >
        {t('Add selection to editor')}
      </button>
    </div>
  );
}
function Review({ preview, profile, change }: Props & { preview: Preview }) {
  const { t } = useLocale();
  const [source, setSource] = useState(preview.reviewed);
  const [confirmed, setConfirmed] = useState(false);
  const ai = useAiTask<Result>('resume.import', preview.id);
  const busy = ai.pending || ['queued', 'running', 'retrying'].includes(ai.run?.status ?? '');
  const contactKeys = Object.keys(preview.contacts) as (keyof Preview['contacts'])[];
  const available = contactKeys.filter((key) => !!preview.contacts[key] && !profile[key]);
  return (
    <div className="import-grid">
      <div>
        <Field label={t('Extracted text')}>
          <textarea rows={14} value={preview.text} readOnly />
        </Field>
        {!!available.length && (
          <>
            <h3>{t('Detected contact details')}</h3>
            <p className="description">{available.map((k) => preview.contacts[k]).join('\n')}</p>
            <button
              type="button"
              className="button"
              onClick={() => {
                const next = { ...profile };
                for (const key of available) next[key] = preview.contacts[key];
                change(next);
              }}
            >
              {t('Fill empty contact fields')}
            </button>
          </>
        )}
      </div>
      <div>
        <Field label={t('Text for AI')}>
          <textarea
            rows={8}
            value={source}
            disabled={busy || !!ai.run}
            onChange={(e) => {
              setSource(e.target.value);
              setConfirmed(false);
            }}
          />
        </Field>
        {!preview.reviewed && (
          <p className="muted">
            {t('No section heading recognized. Copy the extracted text into your profile by hand.')}
          </p>
        )}
        <AiTaskStatus
          ai={ai}
          manual={t('You can copy the extracted text into the fields below.')}
        />
        {ai.state === 'ready' && !!preview.reviewed && !ai.run && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t(
                'I checked this text for personal details and agree to send it to the configured AI provider.',
              )}
            </label>
            <button
              className="button"
              type="button"
              disabled={!confirmed || busy || !source.trim()}
              onClick={() =>
                void ai.start('profile/import', { id: preview.id, consent: true, text: source })
              }
            >
              {t('Suggest profile facts')}
            </button>
          </>
        )}
        {ai.run?.result && (
          <Proposals key={ai.run.id} result={ai.run.result} profile={profile} change={change} />
        )}
      </div>
    </div>
  );
}
export function ProfileImport(props: Props) {
  const { t } = useLocale();
  const [file, setFile] = useState<Preview | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <h2>{t('Resume import')}</h2>
      <p className="muted">
        {t(
          'PDF files up to 5 MB are read locally. Nothing is saved to your profile until you save the form.',
        )}
      </p>
      <Field label={t('Choose a PDF resume.')}>
        <input
          type="file"
          accept=".pdf,application/pdf"
          disabled={busy}
          onChange={async (e) => {
            const selected = e.target.files?.[0];
            if (!selected) return;
            e.target.value = '';
            setError(null);
            setFile(null);
            if (selected.size > 5 * 1024 * 1024) {
              setError(new Error('The PDF exceeds 5 MB.'));
              return;
            }
            setBusy(true);
            try {
              const data = new FormData();
              data.set('file', selected);
              const loaded = await api<Omit<Preview, 'id'>>('profile/extract', data);
              setFile({ ...loaded, id: crypto.randomUUID() });
            } catch (err) {
              setError(err instanceof Error ? err : new Error('Request failed.'));
            } finally {
              setBusy(false);
            }
          }}
        />
      </Field>
      {busy && <p role="status">{t('Reading PDF…')}</p>}
      <ErrorNotice error={error} />
      {file && (
        <>
          <Review key={file.id} preview={file} {...props} />
          <button type="button" className="button" onClick={() => setFile(null)}>
            {t('Close PDF preview')}
          </button>
        </>
      )}
    </section>
  );
}
