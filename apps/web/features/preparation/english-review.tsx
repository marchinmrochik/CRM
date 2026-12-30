'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { mistakeKinds, type EnglishReview } from '../../lib/english';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';

/** Corrections of one check. Nothing becomes a card until the owner presses the button. */
export function EnglishReviewView({
  runId,
  review,
  titles = {},
}: {
  runId: string;
  review: EnglishReview;
  /** Questions by the number of their answer, when there are several. */
  titles?: Record<number, string>;
}) {
  const { t, locale } = useLocale();
  const refresh = useRefresh();
  const kinds = useQuery({
    queryKey: ['english-mistakes', runId],
    queryFn: () => api<Record<string, number>>('english/mistakes'),
  });
  // Until the owner changes something, the mistakes that keep coming back are marked.
  const [changed, setChanged] = useState<ReadonlySet<number> | null>(null);
  const repeated = new Set(
    review.mistakes.flatMap(({ kind }, index) =>
      (kinds.data?.[kind] ?? 0) > 1 ? [index + 1] : [],
    ),
  );
  const chosen = changed ?? repeated;
  const [result, setResult] = useState<{ added: number; known: number } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);
  const add = async () => {
    setPending(true);
    setError(null);
    try {
      setResult(await api('english/mistakes', { runId, chosen: [...chosen] }));
      setChanged(new Set());
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  return (
    <div className="english-review">
      {review.mistakes.length ? (
        <>
          <h3>{t('Most important mistakes')}</h3>
          <ul className="mistakes">
            {review.mistakes.map(({ kind, quote, correction, explanation }, index) => (
              <li key={index}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={chosen.has(index + 1)}
                    onChange={() => {
                      const next = new Set(chosen);
                      if (!next.delete(index + 1)) next.add(index + 1);
                      setChanged(next);
                    }}
                  />
                  <span lang="en">
                    <del>{quote}</del> → <ins>{correction}</ins>
                  </span>
                </label>
                <p>
                  <span className="badge">{t(mistakeKinds[kind] ?? 'Other')}</span>{' '}
                  {repeated.has(index + 1) && (
                    <span className="badge badge-missed">
                      {t('Checks with this kind of mistake: {count}', {
                        count: kinds.data![kind],
                      })}
                    </span>
                  )}{' '}
                  <span lang={locale}>{explanation}</span>
                </p>
              </li>
            ))}
          </ul>
          <div className="button-row">
            <button
              type="button"
              className="button"
              disabled={pending || !chosen.size}
              onClick={() => void add()}
            >
              {t('Make cards of the marked mistakes')}
            </button>
          </div>
          <ErrorNotice error={error} />
          <div role="status">
            {result && (
              <p>
                {t('New cards: {added}. Already there: {known}.', {
                  added: result.added,
                  known: result.known,
                })}
              </p>
            )}
          </div>
        </>
      ) : (
        <p>{t('No important mistakes were found.')}</p>
      )}
      <h3>{t('Corrected version')}</h3>
      {review.answers.map(({ number, corrected }) => (
        <div key={number} lang="en">
          {titles[number] && <h4>{titles[number]}</h4>}
          <p className="description">{corrected}</p>
        </div>
      ))}
      <p className="hint">
        {t('Only the text is checked. Pronunciation is not graded, because AI does not hear it.')}
      </p>
    </div>
  );
}
