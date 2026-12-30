'use client';
import { ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';
import type { Employment } from '../../lib/resume';

export function reorder<T>(rows: T[], index: number, delta: number) {
  const list = [...rows];
  [list[index], list[index + delta]] = [list[index + delta], list[index]];
  return list;
}
export function RowControls({
  index,
  count,
  bullet = false,
  move,
  remove,
}: {
  index: number;
  count: number;
  bullet?: boolean;
  move: (delta: number) => void;
  remove: () => void;
}) {
  const { t } = useLocale();
  const number = index + 1;
  return (
    <div className="button-row">
      <button
        className="icon-button"
        type="button"
        disabled={index === 0}
        aria-label={t(bullet ? 'Move bullet up {number}' : 'Move fact up {number}', { number })}
        onClick={() => move(-1)}
      >
        <ArrowUp size={16} />
      </button>
      <button
        className="icon-button"
        type="button"
        disabled={index === count - 1}
        aria-label={t(bullet ? 'Move bullet down {number}' : 'Move fact down {number}', { number })}
        onClick={() => move(1)}
      >
        <ArrowDown size={16} />
      </button>
      <button
        className="icon-button"
        type="button"
        disabled={bullet && count === 1}
        aria-label={t(bullet ? 'Remove bullet {number}' : 'Remove fact {number}', { number })}
        onClick={remove}
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}
export function EmploymentFields({
  job,
  onChange,
}: {
  job: Employment;
  onChange: (job: Employment) => void;
}) {
  const { t } = useLocale();
  const set = (patch: Partial<Employment>) => onChange({ ...job, ...patch });
  const bullets = job.bullets;
  const length =
    bullets.reduce((n, b) => n + b.text.length, 0) +
    (bullets.length > 1 ? 3 * bullets.length - 1 : 0);
  const invalidOrder =
    job.start && job.end && job.start > (job.end.length === 4 ? job.end + '-12' : job.end);
  return (
    <div className="employment-fields">
      <div className="form-row">
        <Field label={t('Company name')}>
          <input
            maxLength={160}
            value={job.company}
            onChange={(e) => set({ company: e.target.value })}
          />
        </Field>
        <Field label={t('Additional context')}>
          <input
            maxLength={300}
            value={job.details}
            onChange={(e) => set({ details: e.target.value })}
          />
        </Field>
      </div>
      <div className="form-row">
        {(['start', 'end'] as const).map((key) => (
          <Field
            key={key}
            label={key === 'start' ? t('Started (YYYY or YYYY-MM)') : t('Ended (YYYY or YYYY-MM)')}
          >
            <input
              disabled={key === 'end' && job.current}
              pattern="[1-9][0-9]{3}(-(0[1-9]|1[0-2]))?"
              placeholder={key === 'start' ? '2021' : job.current ? '' : '2024-06'}
              maxLength={7}
              value={job[key]}
              onChange={(e) => set({ [key]: e.target.value })}
            />
          </Field>
        ))}
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={job.current}
          onChange={(e) => set({ current: e.target.checked, end: '' })}
        />
        {t('I currently work here')}
      </label>
      {invalidOrder && (
        <p role="alert" className="error">
          {t('End date must not precede start date.')}
        </p>
      )}
      {bullets.map((b, index) => (
        <div key={b.id} className="job-bullet">
          <Field label={t('Bullet {number}', { number: index + 1 })}>
            <textarea
              required
              rows={2}
              value={b.text}
              maxLength={2000}
              onChange={(e) =>
                set({
                  bullets: bullets.map((item) =>
                    item.id === b.id ? { ...item, text: e.target.value } : item,
                  ),
                })
              }
            />
          </Field>
          <RowControls
            bullet
            index={index}
            count={bullets.length}
            move={(delta) => set({ bullets: reorder(bullets, index, delta) })}
            remove={() => set({ bullets: bullets.filter((item) => item.id !== b.id) })}
          />
        </div>
      ))}
      <div className="section-title">
        <button
          className="button"
          type="button"
          disabled={bullets.length >= 25}
          onClick={() => set({ bullets: [...bullets, { id: crypto.randomUUID(), text: '' }] })}
        >
          <Plus size={16} />
          {t('Add bullet')}
        </button>
        <small className={length > 2000 ? 'error' : 'muted'}>{length} / 2000</small>
      </div>
    </div>
  );
}
