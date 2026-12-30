'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import {
  gradeNames,
  grades,
  levelNames,
  type AnswerCheck,
  type AnswerResult,
  type Grade,
  type StudyQuestion,
} from '../../lib/preparation';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';

export function QuestionCard({
  question,
  topic,
  focus,
  onAnswered,
  onSkip,
}: {
  question: StudyQuestion;
  topic: string;
  /** Moves the reader to the question when it replaces the previous one. */
  focus: boolean;
  onAnswered: (result: AnswerResult) => void;
  /** Used when the question was deleted or changed elsewhere, so it can no longer be graded. */
  onSkip: () => void;
}) {
  const { t } = useLocale();
  const ai = useAiTask<AnswerCheck>(
    'answer.grade',
    `${question.id}-${question.version}-${question.repetition}`,
  );
  const check = ai.run?.status === 'succeeded' ? ai.run.result : null;
  const checking = isActiveRun(ai.run);
  /** The check belongs to the text that was sent, so the text stays as it was. */
  const sent = !!ai.run && ai.run.status !== 'cancelled';
  const [answer, setAnswer] = useState(question.answer);
  const [saved, setSaved] = useState(question.answer);
  const [opened, setOpened] = useState(false);
  const open = opened || !!ai.run;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const points = useRef<HTMLHeadingElement>(null);
  const written = !!answer.trim();
  const gone = error instanceof ApiError && [404, 409].includes(error.status);
  useUnsavedChanges(answer.trim() !== saved.trim());
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (opened) points.current?.focus();
  }, [opened]);
  const shown = {
    questionId: question.id,
    version: question.version,
    repetition: question.repetition,
    answer,
  };
  const reveal = async () => {
    setOpened(true);
    if (answer.trim() === saved.trim()) return;
    try {
      await api('preparation/session/draft', shown, 'PUT');
      setSaved(answer);
    } catch {
      // The text stays on the page, which still warns before it is left. The grade sends it again.
    }
  };
  const startCheck = async () => {
    setOpened(true);
    if (await ai.start('preparation/session/check', shown)) setSaved(answer);
  };
  const grade = async (value: Grade) => {
    setPending(true);
    setError(null);
    try {
      const result = await api<AnswerResult>('preparation/session/answers', {
        ...shown,
        grade: value,
        checkId: check ? ai.run!.id : null,
      });
      if (checking) void ai.cancel();
      onAnswered(result);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
      setPending(false);
    }
  };
  const checkButton = ai.state === 'ready' && !sent && (
    <button
      className={`button${written && !open ? ' primary' : ''}`}
      disabled={!written || pending || ai.pending}
      onClick={() => void startCheck()}
    >
      {t('Check with AI')}
    </button>
  );
  return (
    <section className="panel study-question">
      <p className="question-meta">
        <span className="badge">{question.repetition ? t('Repetition') : t('New question')}</span>
        <span>{topic}</span>
        <span>{levelNames[question.level]}</span>
      </p>
      <h2 ref={title} tabIndex={-1} lang={question.language}>
        {question.wording}
      </h2>
      <Field label={t('Your answer (optional)')}>
        <textarea
          rows={5}
          maxLength={10000}
          value={answer}
          disabled={pending || ai.pending}
          readOnly={sent}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </Field>
      {!sent && <p className="hint">{t('Write it here, or answer aloud or in your head.')}</p>}
      {!open ? (
        <div className="button-row">
          {checkButton}
          <button
            className={`button${checkButton && written ? '' : ' primary'}`}
            onClick={() => void reveal()}
          >
            {t('Show key points')}
          </button>
        </div>
      ) : (
        <>
          <h3 ref={points} tabIndex={-1}>
            {t('Key points')}
          </h3>
          <ul>
            {question.keyPoints.map((point, index) => (
              <li key={index}>
                <span lang={question.language}>{point}</span>
                {check && (
                  <>
                    {' '}
                    {check.covered.includes(index + 1) ? (
                      <span className="badge badge-approved">{t('In your answer')}</span>
                    ) : (
                      <span className="badge badge-missed">{t('Missed')}</span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {question.sourceUrl && (
            <p>
              <a href={question.sourceUrl} target="_blank" rel="noreferrer">
                {t('Open source')}
              </a>
            </p>
          )}
          {checkButton && <div className="button-row">{checkButton}</div>}
          {ai.state && ai.state !== 'off' && (
            <AiTaskStatus ai={ai} manual={t('Choose the grade yourself.')} />
          )}
          <div role="status">
            {check && (
              <div className="info-banner answer-check">
                <p>
                  <strong>
                    {t('AI suggests: {grade}', { grade: t(gradeNames[check.grade]) })}
                  </strong>{' '}
                  {t('Confirm this grade or choose another one.')}
                </p>
                {check.advice && <p lang={question.language}>{check.advice}</p>}
              </div>
            )}
          </div>
          <ErrorNotice error={error} />
          {gone && (
            <div className="button-row">
              <button className="button primary" onClick={onSkip}>
                {t('Next question')}
              </button>
            </div>
          )}
          <div className="grades" role="group" aria-label={t('How well did you know it?')}>
            <h3 aria-hidden="true">{t('How well did you know it?')}</h3>
            <p className="hint">{t('The grade decides when this question comes back.')}</p>
            {checking && (
              <p className="hint">{t('You can choose the grade without waiting for AI.')}</p>
            )}
            {grades.map((value) => (
              <button
                key={value}
                className={`button${check?.grade === value ? ' primary' : ''}`}
                disabled={pending}
                onClick={() => void grade(value)}
              >
                {t(gradeNames[value])}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
