'use client';
import { useEffect } from 'react';
import { useLocale } from '../../components/locale';
import { useAiTask, AiTaskStatus } from '../../components/ai-task';

export const optionalFields = {
  location: '',
  stack: '',
  level: '',
  stopConditions: '',
  workMode: 'unknown',
  amount: '',
  currency: '',
  period: '',
};
const fields = { ...optionalFields, title: '', company: '' };
type FieldName = keyof typeof fields;
type Extraction = {
  title: string | null;
  company: string | null;
  location: string | null;
  workMode: string | null;
  level: string | null;
  stack: string[];
  stopConditions: string[];
  salary: { amount: string; currency: string; period: string } | null;
};
export const initialDraft = {
  ...fields,
  url: '',
  description: '',
  channel: '',
  applied: false,
  date: '',
  resume: '',
  targetId: '',
  started: false,
  lastRun: '',
  manual: new Set<string>(),
  suggested: new Set<string>(),
};
export type VacancyDraft = typeof initialDraft;
type Draft = VacancyDraft;
const pay = ['amount', 'currency', 'period'];
function clearSuggestions(draft: Draft) {
  const next = { ...draft, suggested: new Set<string>() };
  for (const key of draft.suggested) next[key as FieldName] = fields[key as FieldName];
  return next;
}
export function manualEdit(draft: Draft, values: Partial<Draft>, targetId: string) {
  const next =
    values.description !== undefined
      ? { ...clearSuggestions(draft), targetId, started: false, lastRun: '' }
      : { ...draft, suggested: new Set(draft.suggested) };
  next.manual = new Set(draft.manual);
  for (const key of Object.keys(values)) {
    for (const field of pay.includes(key) ? pay : [key]) {
      next.manual.add(field);
      next.suggested.delete(field);
    }
  }
  return { ...next, ...values };
}
export function fillDraft(draft: Draft, targetId: string, id: string, result: Extraction) {
  if (!targetId || targetId !== draft.targetId || id === draft.lastRun) return draft;
  const next = clearSuggestions(draft);
  const { stack, stopConditions, salary, ...rest } = result;
  const values = {
    ...rest,
    ...salary,
    stack: stack.join(', '),
    stopConditions: stopConditions.join('\n'),
  };
  for (const [name, value] of Object.entries(values)) {
    if (value && !draft.manual.has(name)) {
      next[name as FieldName] = value;
      next.suggested.add(name);
    }
  }
  next.lastRun = id;
  return next;
}
export function VacancySuggestions({
  draft,
  update,
}: {
  draft: Draft;
  update: React.Dispatch<React.SetStateAction<Draft>>;
}) {
  const { t } = useLocale();
  const { description, targetId } = draft;
  const ai = useAiTask<Extraction>('vacancy.parse', targetId);
  const run = ai.run;
  useEffect(() => {
    if (run?.status === 'succeeded' && run.targetId === targetId && run.result) {
      const result = run.result;
      update((current) => fillDraft(current, targetId, run.id, result));
    }
  }, [run, targetId, update]);
  const waiting = ai.pending || (!!run && ['queued', 'running', 'retrying'].includes(run.status));
  return (
    <>
      {ai.state === 'ready' && (
        <button
          type="button"
          className="button"
          disabled={waiting || !description.trim()}
          onClick={() => {
            update((current) => ({ ...current, started: true }));
            void ai.start('ai/vacancy/parse', { description, targetId, consent: true });
          }}
        >
          {t('Send text to AI and suggest fields')}
        </button>
      )}
      <AiTaskStatus ai={ai} manual={t('Enter the fields by hand.')} />
      {run?.status === 'succeeded' && (
        <p role="status">{t('Review the suggestions before saving.')}</p>
      )}
    </>
  );
}
