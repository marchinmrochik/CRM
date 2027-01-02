'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  dayAfter,
  type PlanSchedule,
  type PlanSettings,
  type StudyState,
} from '../../lib/preparation';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';

type Values = Record<'targetDate' | 'minutesPerDay' | 'minutesPerQuestion' | 'questions', string>;
const questionsPerTopic = 20;
const settings = (values: Values): PlanSettings => ({
  targetDate: values.targetDate,
  minutesPerDay: Number(values.minutesPerDay),
  minutesPerQuestion: Number(values.minutesPerQuestion),
  questions: Number(values.questions),
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});

export function PlanForm({
  study: { plan, available, drafts },
  topics,
  until,
  onSaved,
}: {
  study: StudyState;
  topics: string[];
  /** The day of the interview that the owner came from. */
  until: string | null;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [initial] = useState<Values>(() => ({
    targetDate: until ?? (plan && plan.status !== 'finished' ? plan.targetDate : dayAfter(30)),
    minutesPerDay: String(plan?.minutesPerDay ?? 30),
    minutesPerQuestion: String(plan?.minutesPerQuestion ?? 3),
    questions: String(plan?.questions ?? (available + drafts || topics.length * questionsPerTopic)),
  }));
  const [values, setValues] = useState(initial);
  const [settled, setSettled] = useState(initial);
  useUnsavedChanges(JSON.stringify(values) !== JSON.stringify(initial));
  useEffect(() => {
    const timer = setTimeout(() => setSettled(values), 400);
    return () => clearTimeout(timer);
  }, [values]);
  const preview = useQuery({
    queryKey: ['plan-preview', settled],
    queryFn: () => api<PlanSchedule>('preparation/plan/preview', settings(settled)),
    enabled: Object.values(settled).every(Boolean),
    placeholderData: keepPreviousData,
  });
  const change = (part: Partial<Values>) => setValues((current) => ({ ...current, ...part }));
  const input = (name: keyof Values) => ({
    name,
    required: true,
    value: values[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      change({ [name]: event.target.value }),
  });
  return (
    <section className="panel plan-form">
      <p>
        {t('Topics: {names}', { names: topics.join(', ') })}{' '}
        <Link href="/preparation/topics">{t('Change')}</Link>
      </p>
      <Form
        submit={plan ? t('Save plan') : t('Make a plan')}
        onSubmit={() =>
          api('preparation/plan', { version: plan?.version ?? 0, ...settings(values) }, 'PUT')
        }
        onDone={onSaved}
      >
        <div className="form-row">
          <div>
            <Field label={t('Be ready by')}>
              <input type="date" min={dayAfter(1)} {...input('targetDate')} />
            </Field>
            <p className="hint">
              {t(
                until
                  ? 'This is the day of the interview. Save the plan to study until it.'
                  : 'For example, the date of the interview.',
              )}
            </p>
          </div>
          <div>
            <Field label={t('Minutes a day')}>
              <input type="number" min={5} max={480} {...input('minutesPerDay')} />
            </Field>
          </div>
          <div>
            <Field label={t('How many questions to learn')}>
              <input type="number" min={1} max={2000} {...input('questions')} />
            </Field>
            <p className="hint">
              {t('Approved now: {count}. You can add the others later.', { count: available })}
            </p>
          </div>
          <div>
            <Field label={t('Average minutes per question')}>
              <input type="number" min={1} max={30} {...input('minutesPerQuestion')} />
            </Field>
            <p className="hint">{t('To answer and to read the key points.')}</p>
          </div>
        </div>
        <div className="plan-preview" aria-live="polite">
          {preview.error ? (
            <ErrorNotice error={preview.error} />
          ) : (
            preview.data && <Preview schedule={preview.data} onChange={change} />
          )}
        </div>
      </Form>
    </section>
  );
}
function Preview({
  schedule: { newPerDay, lastNewDay, repetitionDays, phase, fits, offers },
  onChange,
}: {
  schedule: PlanSchedule;
  onChange: (part: Partial<Values>) => void;
}) {
  const { t, day } = useLocale();
  const { questions, minutesPerDay, targetDate } = offers ?? {};
  return (
    <>
      <p>
        {phase === 'new'
          ? t('New questions a day: {count}, until {date}.', {
              count: newPerDay,
              date: day(lastNewDay),
            })
          : t('No new questions now: the last days are for repetition.')}{' '}
        {phase === 'new' &&
          (repetitionDays
            ? t('Then days for repetition: {count}.', { count: repetitionDays })
            : t('One day leaves no time for repetition.'))}
      </p>
      {fits ? (
        <p>{t('The plan fits into your time if you remember most answers.')}</p>
      ) : (
        <div className="info-banner">
          <p>
            <strong>{t('The plan does not fit into your time.')}</strong>{' '}
            {questions || minutesPerDay || targetDate
              ? t('One of these changes is enough:')
              : t('One change is not enough. Choose a later date and fewer questions.')}
          </p>
          <div className="button-row">
            {questions && (
              <button
                type="button"
                className="button"
                onClick={() => onChange({ questions: String(questions) })}
              >
                {t('Fewer questions: {count}', { count: questions })}
              </button>
            )}
            {minutesPerDay && (
              <button
                type="button"
                className="button"
                onClick={() => onChange({ minutesPerDay: String(minutesPerDay) })}
              >
                {t('More minutes a day: {count}', { count: minutesPerDay })}
              </button>
            )}
            {targetDate && (
              <button type="button" className="button" onClick={() => onChange({ targetDate })}>
                {t('Later date: {date}', { date: day(targetDate) })}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
