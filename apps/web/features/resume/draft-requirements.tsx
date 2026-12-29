'use client';
import type { Dispatch, SetStateAction } from 'react';
import { Trash2 } from 'lucide-react';
import { evidenceStates, requirementKinds, type Fact, type Requirement } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';

export function DraftRequirements({
  requirements,
  facts,
  onChange,
}: {
  requirements: Requirement[];
  facts: Fact[];
  onChange: Dispatch<SetStateAction<Requirement[]>>;
}) {
  const { t, label } = useLocale();
  const requirement = (id: string, patch: Partial<Requirement>) =>
    onChange((old) => old.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Requirements and evidence')}</h2>
        <button
          className="button"
          type="button"
          disabled={requirements.length >= 40}
          onClick={() =>
            onChange((old) => [
              ...old,
              {
                id: crypto.randomUUID(),
                quote: '',
                kind: 'mandatory',
                state: 'needs_confirmation',
                factIds: [],
              },
            ])
          }
        >
          {t('Add requirement')}
        </button>
      </div>
      <p className="muted">
        {t('Quote the original description. Map evidence or leave a visible gap.')}
      </p>
      {requirements.map((r, index) => (
        <article className="editor-block" key={r.id}>
          <div className="section-title">
            <strong>{t('Requirement {number}', { number: index + 1 })}</strong>
            <button
              type="button"
              className="icon-button"
              aria-label={t('Remove requirement {number}', { number: index + 1 })}
              onClick={() => onChange((old) => old.filter((x) => x.id !== r.id))}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <Field label={t('Exact vacancy quote')}>
            <textarea
              required
              rows={2}
              maxLength={1500}
              value={r.quote}
              onChange={(e) => requirement(r.id, { quote: e.target.value })}
            />
          </Field>
          <Field label={t('Requirement category')}>
            <select
              value={r.kind}
              onChange={(e) => requirement(r.id, { kind: e.target.value as Requirement['kind'] })}
            >
              {requirementKinds.map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Evidence status')}>
            <select
              value={r.state}
              onChange={(e) =>
                requirement(r.id, {
                  state: e.target.value as Requirement['state'],
                  ...(e.target.value === 'unsupported' ? { factIds: [] } : {}),
                })
              }
            >
              {evidenceStates.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </Field>
          <p className="muted">{t('Evidence facts')}</p>
          {facts.map((f) => (
            <label className="check" key={f.id}>
              <input
                type="checkbox"
                disabled={r.state === 'unsupported'}
                checked={r.factIds.includes(f.id)}
                onChange={(e) =>
                  requirement(r.id, {
                    factIds: e.target.checked
                      ? [...r.factIds, f.id]
                      : r.factIds.filter((id) => id !== f.id),
                  })
                }
              />
              {f.title}
            </label>
          ))}
        </article>
      ))}
      {!requirements.length && (
        <p className="muted">
          {t(
            'No requirements mapped yet. You can publish a general resume or add requirements for this vacancy.',
          )}
        </p>
      )}
    </section>
  );
}
