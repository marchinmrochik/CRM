'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '../../lib/api';
import { toLines, type Asked, type Debrief } from '../../lib/interview-help';
import { gradeNames, languageNames, levelNames, levels, type Level } from '../../lib/preparation';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { useCatalog, useStudyChoice } from '../preparation/queries';
import { TechnologySelect } from '../preparation/technology-select';

type Open = 'edit' | 'bank' | null;
interface Props {
  applicationId: string;
  item: Asked;
  level: Level;
  onChange: (next: Debrief) => void;
}
export function AskedQuestion({ applicationId, item, level, onChange }: Props) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState<Open>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const { review, known } = item;
  const send = async (path: string, body: object, method = 'POST') => {
    setPending(true);
    setError(null);
    try {
      onChange(await api<Debrief>(`applications/${applicationId}/asked/${path}`, body, method));
      setOpen(null);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  return (
    <li className="panel">
      {open === 'edit' ? (
        <Edit item={item} pending={pending} onCancel={() => setOpen(null)} send={send} />
      ) : (
        <>
          <h3>{item.question}</h3>
          {item.answer ? (
            <p className="description">{item.answer}</p>
          ) : (
            <p className="muted">{t('No answer recorded.')}</p>
          )}
          {review && (
            <>
              <p className="question-meta">
                {review.grade && <span className="badge">{t(gradeNames[review.grade])}</span>}
                {review.topic && <span>{review.topic}</span>}
              </p>
              {review.comment && <p lang={locale}>{review.comment}</p>}
              <h4>{t('Key points')}</h4>
              <ul>
                {review.keyPoints.map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>
              {review.better && (
                <details>
                  <summary>{t('A better answer')}</summary>
                  <p className="description">{review.better}</p>
                </details>
              )}
            </>
          )}
          {item.questionId ? (
            <p>
              <Link href={`/preparation/questions/${item.questionId}`}>
                {t('In your questions')}
              </Link>
            </p>
          ) : known ? (
            <div className="info-banner">
              <p>
                {known.same
                  ? t('You already have this question:')
                  : t('You already have a similar question:')}{' '}
                <Link href={`/preparation/questions/${known.questionId}`}>{known.wordings[0]}</Link>
              </p>
              {!known.same &&
                (known.room ? (
                  <button
                    className="button"
                    disabled={pending}
                    onClick={() =>
                      void send(`${item.id}/bank`, { as: 'wording', questionId: known.questionId })
                    }
                  >
                    {t('Add as another wording')}
                  </button>
                ) : (
                  <p>{t('It already has three wordings.')}</p>
                ))}
            </div>
          ) : (
            open !== 'bank' && (
              <button className="button" onClick={() => setOpen('bank')}>
                {t('Add to my questions')}
              </button>
            )
          )}
          {open === 'bank' && (
            <ToBank
              item={item}
              level={level}
              pending={pending}
              onCancel={() => setOpen(null)}
              send={send}
            />
          )}
          <ErrorNotice error={error} />
          <div className="button-row">
            <button className="text-button" onClick={() => setOpen('edit')}>
              {t('Edit')}
            </button>
            <button
              className="text-button danger"
              disabled={pending}
              onClick={async () => {
                const text = t('Delete this question from the list?');
                if (await ask({ text, action: t('Delete'), danger: true }))
                  void send(item.id, {}, 'DELETE');
              }}
            >
              {t('Delete')}
            </button>
          </div>
        </>
      )}
    </li>
  );
}
interface FormProps {
  item: Asked;
  pending: boolean;
  onCancel: () => void;
  send: (path: string, body: object, method?: string) => Promise<void>;
}
function Edit({ item, pending, onCancel, send }: FormProps) {
  const { t } = useLocale();
  const [question, setQuestion] = useState(item.question);
  const [answer, setAnswer] = useState(item.answer);
  useUnsavedChanges(question !== item.question || answer !== item.answer);
  return (
    <>
      <Field label={t('Question')}>
        <textarea
          rows={2}
          maxLength={1000}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </Field>
      <Field label={t('What I answered (optional)')}>
        <textarea
          rows={5}
          maxLength={10000}
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </Field>
      <div className="button-row">
        <button
          className="button primary"
          disabled={pending || !question.trim()}
          onClick={() => void send(item.id, { question, answer }, 'PUT')}
        >
          {t('Save')}
        </button>
        <button className="button" onClick={onCancel}>
          {t('Cancel')}
        </button>
      </div>
    </>
  );
}
/** The question is saved as a draft, so it is studied only after the owner approves it. */
function ToBank({ item, level: suggested, pending, onCancel, send }: FormProps & { level: Level }) {
  const { t, locale } = useLocale();
  const catalog = useCatalog();
  const choice = useStudyChoice();
  const [topic, setTopic] = useState<string | null>(null);
  const [level, setLevel] = useState(suggested);
  const [language, setLanguage] = useState<string | null>(null);
  const [points, setPoints] = useState(item.review?.keyPoints.join('\n') ?? '');
  if (!catalog.data || !choice.data) return <ErrorNotice error={catalog.error ?? choice.error} />;
  const technologyId =
    topic ??
    catalog.data.technologies.find((technology) => technology.names.en === item.review?.topic)
      ?.id ??
    '';
  return (
    <div className="to-bank">
      <div className="form-row">
        <Field label={t('Topic')}>
          <TechnologySelect
            catalog={catalog.data}
            empty={t('Choose a topic')}
            value={technologyId}
            onChange={(event) => setTopic(event.target.value)}
          />
        </Field>
        <Field label={t('Level')}>
          <select value={level} onChange={(event) => setLevel(event.target.value as Level)}>
            {levels.map((value) => (
              <option key={value} value={value}>
                {levelNames[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Language of the question')}>
          <select
            value={language ?? choice.data.language ?? locale}
            onChange={(event) => setLanguage(event.target.value)}
          >
            {Object.entries(languageNames).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t('Key points of a good answer, one per line')}>
        <textarea
          rows={4}
          maxLength={6000}
          value={points}
          onChange={(event) => setPoints(event.target.value)}
        />
      </Field>
      <div className="button-row">
        <button
          className="button primary"
          disabled={pending || !technologyId || !toLines(points).length}
          onClick={() =>
            void send(`${item.id}/bank`, {
              as: 'question',
              technologyId,
              level,
              language: language ?? choice.data.language ?? locale,
              keyPoints: toLines(points),
            })
          }
        >
          {t('Save as a draft question')}
        </button>
        <button className="button" onClick={onCancel}>
          {t('Cancel')}
        </button>
      </div>
    </div>
  );
}
