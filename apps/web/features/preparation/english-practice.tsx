'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import {
  browserTimezone,
  cardKinds,
  nextCard,
  practiceAddress,
  type EnglishCard,
  type EnglishReview,
  type EnglishState,
} from '../../lib/english';
import { gradeNames, grades, type Grade } from '../../lib/preparation';
import { stopSpeaking } from '../../lib/speech-output';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageHeader } from '../../components/page-header';
import { ReadAloud } from '../../components/read-aloud';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { englishQuery } from './english-page';
import { EnglishReviewView } from './english-review';
import { VoiceAnswer, type Voice } from './voice-answer';
import './preparation.css';

export function EnglishPractice({ card: key, voice }: { card: string; voice?: Voice }) {
  const { t, day } = useLocale();
  const router = useRouter();
  const client = useQueryClient();
  // The card on the screen stays as it is until it is graded.
  const query = useQuery({ ...englishQuery, refetchOnReconnect: false });
  const [last, setLast] = useState<string | null>(null);
  const card = query.data?.cards.find((item) => item.key === key);
  const graded = async (dueOn: string) => {
    const state = await client.fetchQuery({ ...englishQuery, staleTime: 0 });
    setLast(dueOn);
    const next = nextCard((state as EnglishState).cards, key);
    if (next) router.replace(practiceAddress(next.key, !!voice));
    else if (voice) location.assign('/preparation/english');
    else router.push('/preparation/english');
  };
  if (query.data && !card)
    return (
      <NotFound
        title={t('Card not found')}
        href="/preparation/english"
        action={t('Back to English')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  return (
    <>
      <PageHeader title={t('English practice')} subtitle={card && t(cardKinds[card.kind])} />
      <ErrorNotice error={query.error} />
      <p className="session-status" role="status">
        {last && t('Recorded. Next repetition: {date}', { date: day(last) })}
      </p>
      {card && (
        <Practice
          key={`${card.key}-${card.repetition}`}
          card={card}
          voice={voice}
          focus={!!last}
          onGraded={graded}
          onReload={() => void query.refetch()}
        />
      )}
      <p className="button-row">
        <Link href="/preparation/english">{t('Back to English')}</Link>
        {card && (
          <a href={practiceAddress(card.key, !voice)}>
            {voice ? t('Back to typing') : t('Answer by voice')}
          </a>
        )}
      </p>
    </>
  );
}
function Practice({
  card,
  voice,
  focus,
  onGraded,
  onReload,
}: {
  card: EnglishCard;
  voice?: Voice;
  focus: boolean;
  onGraded: (dueOn: string) => Promise<void>;
  onReload: () => void;
}) {
  const { t, locale } = useLocale();
  const ai = useAiTask<EnglishReview>('english.review', `${card.key}-${card.repetition}`);
  const review = ai.run?.status === 'succeeded' ? ai.run.result : null;
  const [answer, setAnswer] = useState(card.answer);
  const [saved, setSaved] = useState(card.answer);
  const [speaking, setSpeaking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useUnsavedChanges(answer.trim() !== saved.trim());
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  const checked = !!review && answer.trim() === saved.trim();
  const check = async () => {
    const sent = answer.trim();
    const started = await ai.start('english/check', {
      key: card.key,
      repetition: card.repetition,
      answer: sent,
      explainIn: locale,
    });
    if (started) setSaved(sent);
  };
  const grade = async (value: Grade) => {
    setPending(true);
    setError(null);
    try {
      const { dueOn } = await api<{ dueOn: string }>('english/grades', {
        key: card.key,
        repetition: card.repetition,
        grade: value,
        timezone: browserTimezone(),
      });
      setSaved(answer);
      await onGraded(dueOn);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  const locked = pending || ai.pending || isActiveRun(ai.run);
  return (
    <section className="panel study-question">
      <h2 ref={title} tabIndex={-1} lang="en">
        {card.prompt}
      </h2>
      <ReadAloud text={card.prompt} language="en" />
      {!!card.points.length && (
        <details>
          <summary>{t('What to mention')}</summary>
          <ul lang="en">
            {card.points.map((point, index) => (
              <li key={index}>{point}</li>
            ))}
          </ul>
          {locale === 'ru' && card.translation && (
            <p>{t('Translation: {text}', { text: card.translation })}</p>
          )}
        </details>
      )}
      {voice && (
        <VoiceAnswer
          voice={voice}
          language="en"
          disabled={locked}
          onStart={stopSpeaking}
          onBusy={setSpeaking}
          onText={(text) => setAnswer((before) => [before.trim(), text].filter(Boolean).join(' '))}
        />
      )}
      <Field label={t('Your answer in English')}>
        <textarea
          lang="en"
          rows={6}
          maxLength={10000}
          value={answer}
          disabled={locked}
          onChange={(event) => {
            stopSpeaking();
            setAnswer(event.target.value);
          }}
        />
      </Field>
      {ai.state === 'ready' && !checked && !isActiveRun(ai.run) && (
        <div className="button-row">
          <button
            className="button primary"
            disabled={locked || speaking || !answer.trim()}
            onClick={() => void check()}
          >
            {t('Check my English')}
          </button>
        </div>
      )}
      {ai.state && (
        <AiTaskStatus
          ai={ai}
          manual={t('Say the answer aloud, compare it with the points and choose the grade.')}
        />
      )}
      {checked && <EnglishReviewView runId={ai.run!.id} review={review} />}
      <ErrorNotice error={error} />
      {error instanceof ApiError && [404, 409].includes(error.status) && (
        <button className="button" onClick={onReload}>
          {t('Reload the card')}
        </button>
      )}
      <div className="grades" role="group" aria-label={t('How easy was it to say?')}>
        <h3 aria-hidden="true">{t('How easy was it to say?')}</h3>
        <p className="hint">{t('The grade decides when this card comes back.')}</p>
        {grades.map((value) => (
          <button
            key={value}
            className="button"
            disabled={locked || speaking}
            onClick={() => void grade(value)}
          >
            {t(gradeNames[value])}
          </button>
        ))}
      </div>
    </section>
  );
}
