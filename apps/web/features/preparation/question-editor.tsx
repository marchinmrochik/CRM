'use client';
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  languageNames,
  languages,
  levelNames,
  levels,
  maxWordings,
  type Catalog,
  type Level,
  type Question,
  type QuestionContent,
} from '../../lib/preparation';
import type { Locale } from '../../lib/translations';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { TechnologySelect } from './technology-select';

const contentOf = (question: QuestionContent): QuestionContent => ({
  technologyId: question.technologyId,
  level: question.level,
  language: question.language,
  state: question.state,
  wordings: question.wordings,
  keyPoints: question.keyPoints,
  sourceUrl: question.sourceUrl,
});
export function QuestionEditor({
  catalog,
  initial,
  saved = false,
  onSave,
  onSaved,
  onDelete,
}: {
  catalog: Catalog;
  initial: QuestionContent;
  saved?: boolean;
  onSave: (content: QuestionContent) => Promise<Question>;
  onSaved: (question: Question) => void;
  onDelete?: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [original] = useState(() => contentOf(initial));
  const [content, setContent] = useState(original);
  const [points, setPoints] = useState(() => original.keyPoints.join('\n'));
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const dirty =
    JSON.stringify(content) !== JSON.stringify(original) ||
    points !== original.keyPoints.join('\n');
  useUnsavedChanges(dirty);
  const set = (patch: Partial<QuestionContent>) => setContent((old) => ({ ...old, ...patch }));
  const { wordings } = content;
  return (
    <Form
      submit={t('Save question')}
      onSubmit={async () => {
        const question = await onSave({
          ...content,
          wordings: wordings.filter((wording) => wording.trim()),
          keyPoints: points.split('\n').filter((point) => point.trim()),
        });
        onSaved(question);
      }}
    >
      <section className="panel question-editor">
        <div className="form-row">
          <Field label={t('Topic')}>
            <TechnologySelect
              catalog={catalog}
              empty={t('Choose a topic')}
              required
              value={content.technologyId}
              onChange={(event) => set({ technologyId: event.target.value })}
            />
          </Field>
          <Field label={t('Level')}>
            <select
              value={content.level}
              onChange={(event) => set({ level: event.target.value as Level })}
            >
              {levels.map((value) => (
                <option key={value} value={value}>
                  {levelNames[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {wordings.map((wording, index) => (
          <div className="wording" key={index}>
            <Field
              label={index ? t('Wording {number}', { number: index + 1 }) : t('Question text')}
            >
              <textarea
                required={!index}
                maxLength={1000}
                lang={content.language}
                value={wording}
                onChange={(event) => set({ wordings: wordings.with(index, event.target.value) })}
              />
            </Field>
            {index > 0 && (
              <button
                type="button"
                className="icon-button"
                aria-label={t('Remove wording {number}', { number: index + 1 })}
                onClick={() => set({ wordings: wordings.toSpliced(index, 1) })}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
        {wordings.length < maxWordings && (
          <button
            type="button"
            className="button"
            onClick={() => set({ wordings: [...wordings, ''] })}
          >
            <Plus size={17} aria-hidden="true" />
            {t('Add another wording')}
          </button>
        )}
        <p className="muted">
          {t(
            'Up to three wordings of the same question help you remember the idea, not the sentence.',
          )}
        </p>
        <Field label={t('Key points of a good answer, one per line')}>
          <textarea
            required
            rows={6}
            lang={content.language}
            value={points}
            onChange={(event) => setPoints(event.target.value)}
          />
        </Field>
        <div className="form-row">
          <Field label={t('Question language')}>
            <select
              value={content.language}
              onChange={(event) => set({ language: event.target.value as Locale })}
            >
              {languages.map((value) => (
                <option key={value} value={value}>
                  {languageNames[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Source link (optional)')}>
            <input
              type="url"
              maxLength={2000}
              placeholder="https://example.com"
              value={content.sourceUrl ?? ''}
              onChange={(event) => set({ sourceUrl: event.target.value || null })}
            />
          </Field>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={content.state === 'approved'}
            onChange={(event) => set({ state: event.target.checked ? 'approved' : 'draft' })}
          />
          {t('Approved: use this question for studying')}
        </label>
        {onDelete && (
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              const text = t('Delete this question?');
              if (!(await ask({ text, action: t('Delete'), danger: true }))) return;
              setDeleteError(null);
              onDelete().catch(setDeleteError);
            }}
          >
            {t('Delete question')}
          </button>
        )}
      </section>
      <ErrorNotice error={deleteError} />
      {saved && !dirty && <p role="status">{t('Changes saved.')}</p>}
    </Form>
  );
}
