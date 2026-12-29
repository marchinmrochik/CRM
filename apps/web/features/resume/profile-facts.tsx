'use client';
import { Plus, Trash2 } from 'lucide-react';
import { factKinds, type Fact } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';

export function ProfileFacts({
  facts,
  onChange,
}: {
  facts: Fact[];
  onChange: (facts: Fact[]) => void;
}) {
  const { t, label } = useLocale();
  // An edited fact needs a new confirmation.
  const edit = (id: string, patch: Partial<Fact>) =>
    onChange(facts.map((fact) => (fact.id === id ? { ...fact, approved: false, ...patch } : fact)));
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Profile facts')}</h2>
        <button
          className="button"
          type="button"
          disabled={facts.length >= 60}
          onClick={() =>
            onChange([
              ...facts,
              {
                id: crypto.randomUUID(),
                kind: 'experience',
                title: '',
                context: '',
                text: '',
                approved: false,
              },
            ])
          }
        >
          <Plus size={16} />
          {t('Add fact')}
        </button>
      </div>
      {!facts.length && (
        <p className="muted">
          {t(
            'Add your real experience, skills, achievements and education. Nothing is filled in automatically.',
          )}
        </p>
      )}
      {facts.map((f, index) => (
        <article className="editor-block" key={f.id}>
          <div className="section-title">
            <strong>{t('Fact {number}', { number: index + 1 })}</strong>
            <button
              className="icon-button"
              type="button"
              aria-label={t('Remove fact {number}', { number: index + 1 })}
              onClick={() => onChange(facts.filter((x) => x.id !== f.id))}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <div className="form-row">
            <Field label={t('Fact category')}>
              <select
                value={f.kind}
                onChange={(e) => edit(f.id, { kind: e.target.value as Fact['kind'] })}
              >
                {factKinds.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Fact title')}>
              <input
                required
                maxLength={160}
                value={f.title}
                onChange={(e) => edit(f.id, { title: e.target.value })}
              />
            </Field>
          </div>
          <Field label={t('Company, role and dates / context')}>
            <input
              maxLength={300}
              value={f.context}
              onChange={(e) => edit(f.id, { context: e.target.value })}
            />
          </Field>
          <Field label={t('Confirmed experience or achievement')}>
            <textarea
              required
              rows={3}
              maxLength={2000}
              value={f.text}
              onChange={(e) => edit(f.id, { text: e.target.value })}
            />
          </Field>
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
