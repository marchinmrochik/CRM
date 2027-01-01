'use client';
import { Plus } from 'lucide-react';
import { factKinds, type Fact, type FactKind } from '../../lib/resume';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';
import { EmploymentFields, reorder, RowControls } from './employment';

const labels = {
  summary: ['Summary heading', 'Profile summary'],
  skill: ['Skill or group', 'Skills and tools'],
  experience: ['Role title', ''],
  achievement: ['Achievement title', 'Confirmed experience or achievement'],
  project: ['Project name', 'Contribution and results'],
  education: ['Degree or qualification', 'Education details'],
  language: ['Language name', 'Proficiency'],
};
const employment = (fact: Fact) => ({
  company: '',
  details: fact.context,
  start: '',
  end: '',
  current: false,
  bullets: [{ id: fact.id, text: fact.text }],
});

export function ProfileFacts({
  facts,
  onChange,
}: {
  facts: Fact[];
  onChange: (facts: Fact[]) => void;
}) {
  const { t, label } = useLocale();
  const waiting = facts.filter((fact) => !fact.approved).length;
  const edit = (id: string, patch: Partial<Fact>) =>
    onChange(facts.map((f) => (f.id === id ? { ...f, approved: false, ...patch } : f)));
  const add = (kind: FactKind) => {
    const id = crypto.randomUUID();
    const fact: Fact = { id, kind, title: '', context: '', text: '', approved: false };
    if (kind === 'experience') fact.job = employment(fact);
    onChange([...facts, fact]);
    requestAnimationFrame(() =>
      document
        .getElementById('fact-' + id)
        ?.querySelector('input')
        ?.focus(),
    );
  };
  async function changeCategory(f: Fact, kind: FactKind) {
    if (kind === 'experience') return edit(f.id, { kind, job: employment(f) });
    if (!f.job) return edit(f.id, { kind });
    const { company, start, end, current, details, bullets } = f.job;
    if (
      (company || start || end || current || bullets.length > 1) &&
      !(await ask({
        text: t(
          'Convert the job to plain text? Dates and bullets will no longer be separate fields.',
        ),
        action: t('Convert'),
      }))
    )
      return;
    edit(f.id, {
      kind,
      job: undefined,
      context: [company, start, current ? t('Present day') : end, details]
        .filter(Boolean)
        .join(' · '),
      text: bullets.map((b) => b.text).join('\n'),
    });
  }
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Profile facts')}</h2>
        <span className="muted">{facts.length} / 60</span>
      </div>
      {waiting > 0 && (
        <div className="info-banner approve-all">
          <span>
            {t('Not confirmed: {count}. They cannot enter a resume.', { count: waiting })}
          </span>
          <button
            type="button"
            className="button"
            onClick={async () => {
              const text = t('Did you read every fact, and is all of it true?');
              if (await ask({ text, action: t('Yes, confirm all') }))
                onChange(facts.map((fact) => ({ ...fact, approved: true })));
            }}
          >
            {t('Confirm all facts')}
          </button>
        </div>
      )}
      <div className="profile-toolbar" role="group" aria-label={t('Add fact')}>
        {factKinds.map((k) => (
          <button
            key={k}
            type="button"
            className="button"
            disabled={facts.length >= 60}
            onClick={() => add(k)}
          >
            <Plus size={15} />
            {label(k)}
          </button>
        ))}
      </div>
      {!facts.length && (
        <p className="muted">
          {t(
            'Add your real experience, skills, achievements and education. Nothing is filled in automatically.',
          )}
        </p>
      )}
      {facts.map((f, index) => (
        <article key={f.id} id={'fact-' + f.id} className="editor-block resume-fact">
          <div className="section-title">
            <strong>
              {index + 1} · {label(f.kind)}
            </strong>
            <RowControls
              index={index}
              count={facts.length}
              move={(delta) => onChange(reorder(facts, index, delta))}
              remove={() => onChange(facts.filter((x) => x.id !== f.id))}
            />
          </div>
          <div className="form-row">
            <Field label={t('Fact category')}>
              <select
                value={f.kind}
                onChange={(e) => void changeCategory(f, e.target.value as FactKind)}
              >
                {factKinds.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t(labels[f.kind][0])}>
              <input
                required
                maxLength={160}
                value={f.title}
                onChange={(e) => edit(f.id, { title: e.target.value })}
              />
            </Field>
          </div>
          {f.job ? (
            <EmploymentFields job={f.job} onChange={(job) => edit(f.id, { job })} />
          ) : (
            <>
              <Field label={t(f.kind === 'education' ? 'School and dates' : 'Additional context')}>
                <input
                  maxLength={300}
                  value={f.context}
                  onChange={(e) => edit(f.id, { context: e.target.value })}
                />
              </Field>
              <Field label={t(labels[f.kind][1])}>
                <textarea
                  required
                  rows={f.kind === 'language' ? 1 : 3}
                  maxLength={2000}
                  value={f.text}
                  onChange={(e) => edit(f.id, { text: e.target.value })}
                />
              </Field>
            </>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={f.approved}
              onChange={(e) => edit(f.id, { approved: e.target.checked })}
            />
            {t('I confirm this fact is accurate')}
          </label>
        </article>
      ))}
    </section>
  );
}
