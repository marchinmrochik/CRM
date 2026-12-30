'use client';
import { useState } from 'react';
import { api } from '../../lib/api';
import {
  gradeNames,
  type MockInterview,
  type MockReport,
  type MockTurn,
} from '../../lib/preparation';
import type { EnglishReview } from '../../lib/english';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Empty, ErrorNotice } from '../../components/ui';
import { EnglishReviewView } from './english-review';

type Review = MockReport['turns'][number];
interface Added {
  added: number;
  again: number;
  similar: number;
  outside: number;
}
export function MockReportView({ mock }: { mock: MockInterview }) {
  const { t } = useLocale();
  const ai = useAiTask<MockReport>('interview.report', mock.id);
  const report = ai.run?.status === 'succeeded' ? ai.run.result : null;
  const reviews = new Map(report?.turns.map((turn) => [turn.position, turn]));
  if (!mock.turns.length)
    return (
      <section className="panel">
        <Empty title={t('This interview ended without answers')}>
          {t('Start another one when you are ready.')}
        </Empty>
      </section>
    );
  const canStart = ai.state === 'ready' && !ai.run;
  return (
    <>
      <section className="panel">
        <h2>{t('Review')}</h2>
        {report ? (
          <p lang={mock.language}>{report.summary}</p>
        ) : (
          <>
            {!isActiveRun(ai.run) && (
              <p>{t('Compare your answers with the key points below, or let AI review them.')}</p>
            )}
            <AiTaskStatus
              ai={ai}
              manual={t('Compare your answers with the key points yourself.')}
            />
            {(canStart || (ai.state === 'ready' && ai.run?.status === 'cancelled')) && (
              <button
                className="button primary"
                disabled={ai.pending}
                onClick={() => void ai.start(`preparation/mock/${mock.id}/report`, {})}
              >
                {t('Review with AI')}
              </button>
            )}
          </>
        )}
      </section>
      <Turns key={report ? 'reviewed' : 'open'} mock={mock} reviews={reviews} />
      {mock.reviewEnglish && <EnglishOfInterview mock={mock} />}
    </>
  );
}
/** Separate from the review above: mistakes of language do not change the technical grades. */
function EnglishOfInterview({ mock }: { mock: MockInterview }) {
  const { t, locale } = useLocale();
  const ai = useAiTask<EnglishReview>('english.review', mock.id);
  if (!mock.turns.some((turn) => turn.answer)) return null;
  const review = ai.run?.status === 'succeeded' ? ai.run.result : null;
  return (
    <section className="panel">
      <h2>{t('Your English')}</h2>
      {review ? (
        <EnglishReviewView
          runId={ai.run!.id}
          review={review}
          titles={Object.fromEntries(mock.turns.map((turn) => [turn.position, turn.question]))}
        />
      ) : (
        <>
          <p>{t('A check of the language only. It does not change the grades of your answers.')}</p>
          <AiTaskStatus ai={ai} manual={t('Practise with your own cards on the English page.')} />
          {ai.state === 'ready' && (!ai.run || ai.run.status === 'cancelled') && (
            <button
              className="button"
              disabled={ai.pending}
              onClick={() =>
                void ai.start(`preparation/mock/${mock.id}/english`, { explainIn: locale })
              }
            >
              {t('Check my English')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
/** The weak questions are marked already; the owner decides which of them to study. */
function Turns({ mock, reviews }: { mock: MockInterview; reviews: Map<number, Review> }) {
  const { t } = useLocale();
  const refresh = useRefresh();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(
    () =>
      new Set(
        mock.turns
          .filter((turn) => turn.canStudy && reviews.get(turn.position)?.repeat)
          .map((turn) => turn.position),
      ),
  );
  const [result, setResult] = useState<Added | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);
  const study = async () => {
    setPending(true);
    setError(null);
    try {
      setResult(
        await api<Added>(`preparation/mock/${mock.id}/questions`, { positions: [...chosen] }),
      );
      setChosen(new Set());
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  return (
    <>
      <ol className="mock-turns">
        {mock.turns.map((turn) => (
          <li key={turn.position} className="panel">
            <Turn turn={turn} review={reviews.get(turn.position)} language={mock.language} />
            {turn.canStudy && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={chosen.has(turn.position)}
                  onChange={() => {
                    const next = new Set(chosen);
                    if (!next.delete(turn.position)) next.add(turn.position);
                    setChosen(next);
                  }}
                />
                {t('Study this question')}
              </label>
            )}
          </li>
        ))}
      </ol>
      <ErrorNotice error={error} />
      <div role="status">
        {result && (
          <p className="info-banner">
            {[
              result.added && t('Added to your questions: {count}.', { count: result.added }),
              result.again &&
                t('Known questions that come back soon: {count}.', { count: result.again }),
              result.similar &&
                t('Similar ones you already have: {count}.', { count: result.similar }),
              result.outside &&
                t(
                  'Not among the topics, levels or language of your study plan: {count}. Add the topic in What to study.',
                  { count: result.outside },
                ),
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        )}
      </div>
      <div className="button-row">
        <button
          className="button primary"
          disabled={pending || !chosen.size}
          onClick={() => void study()}
        >
          {t('Add chosen questions to study: {count}', { count: chosen.size })}
        </button>
      </div>
    </>
  );
}
function Turn({ turn, review, language }: { turn: MockTurn; review?: Review; language: string }) {
  const { t } = useLocale();
  return (
    <>
      <p className="question-meta">
        <span>{turn.topic}</span>
        {turn.followUp && <span>{t('Follow-up question')}</span>}
        {review && <span className="badge">{t(gradeNames[review.grade])}</span>}
      </p>
      <h3 lang={language}>{turn.question}</h3>
      <p className="description" lang={language}>
        {turn.answer || t('I do not know')}
      </p>
      {review?.strength && (
        <p>
          <strong>{t('What was good')}:</strong> <span lang={language}>{review.strength}</span>
        </p>
      )}
      <h4>{t('Key points')}</h4>
      <ul>
        {turn.keyPoints.map((point, index) => (
          <li key={index}>
            <span lang={language}>{point}</span>{' '}
            {review &&
              (review.missed.includes(index + 1) ? (
                <span className="badge badge-missed">{t('Missed')}</span>
              ) : (
                <span className="badge badge-approved">{t('In your answer')}</span>
              ))}
          </li>
        ))}
      </ul>
      {review?.better && (
        <details>
          <summary>{t('A better answer')}</summary>
          <p className="description" lang={language}>
            {review.better}
          </p>
        </details>
      )}
    </>
  );
}
