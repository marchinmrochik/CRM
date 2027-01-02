'use client';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';
import { CurrencyOptions } from './currency-options';
import { optionalFields, type VacancyDraft } from './vacancy-suggestions';

export const useCaption = (draft: VacancyDraft) => {
  const { t } = useLocale();
  return (name: string, text: string) =>
    t(text) + (draft.suggested.has(name) ? ' · ' + t('Suggested by AI') : '');
};
/** Everything about a vacancy that may stay empty. */
export function VacancyFields({
  draft,
  change,
}: {
  draft: VacancyDraft;
  change: (values: Partial<VacancyDraft>) => void;
}) {
  const { t, label } = useLocale();
  const caption = useCaption(draft);
  const input = (key: keyof typeof optionalFields) => ({
    name: key,
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      change({ [key]: e.target.value }),
  });
  return (
    <details open={!!draft.lastRun || Object.keys(optionalFields).some((k) => draft.manual.has(k))}>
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
  );
}
