'use client';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';
import { sameClock, toZone } from '../../lib/zoned-time';

/** The time on the owner's clock, and also on the clock of the interview when it differs. */
export function InterviewTime({ at, timezone }: { at: string; timezone: string }) {
  const { t, date } = useLocale();
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      <time dateTime={at}>{date(at)}</time>
      {!sameClock(at, own, timezone) && (
        <span className="muted">
          {' '}
          ({t('{time} in {timezone}', { time: toZone(at, timezone).slice(11), timezone })})
        </span>
      )}
    </>
  );
}
/** What is already known about an interview. The date is on the clock of its time zone. */
export interface InterviewDraft {
  type?: string;
  timezone?: string;
  scheduledAt?: string;
}
/** Type, time zone and date of an interview. An optional date is sent only when it is filled in. */
export function InterviewFields({
  required = false,
  initial,
}: {
  required?: boolean;
  initial?: InterviewDraft;
}) {
  const { t, label } = useLocale();
  return (
    <>
      <div className="form-row">
        <Field label={t('Interview type')}>
          <select name="type" defaultValue={initial?.type}>
            {['recruiter', 'technical', 'final', 'other'].map((type) => (
              <option key={type} value={type}>
                {label(type)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Timezone')}>
          <input
            name="timezone"
            defaultValue={initial?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
            required
          />
        </Field>
      </div>
      <Field label={t('Scheduled date')}>
        <input
          name="scheduledAt"
          type="datetime-local"
          required={required}
          defaultValue={initial?.scheduledAt}
        />
      </Field>
      <p className="muted">{t('The time is on the clock of this time zone.')}</p>
    </>
  );
}
