'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { languageNames, levelNames, type MockInterview } from '../../lib/preparation';
import { AiTaskStatus, isActiveRun, useAiTask } from '../../components/ai-task';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field } from '../../components/ui';
import { ReadAloud } from '../../components/read-aloud';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { stopSpeaking } from '../../lib/speech-output';
import { MockReportView } from './mock-report';
import { VoiceAnswer, type Voice } from './voice-answer';
import './preparation.css';

export function MockPage({ id, voice }: { id: string; voice?: Voice }) {
  const { t } = useLocale();
  const router = useRouter();
  const client = useQueryClient();
  const key = ['mock-interview', id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api<MockInterview>(`preparation/mock/${id}`),
    refetchInterval: ({ state }) => (state.data?.waiting ? 1500 : false),
  });
  const [error, setError] = useState<Error | null>(null);
  const [pending, setPending] = useState(false);
  const address = `/preparation/interview/${id}`;
  // Only a running interview needs the microphone.
  const leave = !!voice && query.data?.state === 'finished';
  useEffect(() => {
    if (leave) location.replace(address);
  }, [leave, address]);
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <NotFound
        title={t('Interview not found')}
        href="/preparation/interview"
        action={t('Back to mock interviews')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  const mock = query.data;
  /** Returns false when the change was refused, so that nothing typed is lost. */
  const send = async (action: string, body: object = {}) => {
    setPending(true);
    setError(null);
    try {
      const next = await api<MockInterview>(`preparation/mock/${id}/${action}`, body);
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, next);
      void client.invalidateQueries({ queryKey: ['mock-interviews'] });
      return true;
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
      return false;
    } finally {
      setPending(false);
    }
  };
  const remove = async () => {
    if (
      !(await ask({
        text: t('Delete this interview with its answers and review?'),
        action: t('Delete'),
        danger: true,
      }))
    )
      return;
    setPending(true);
    try {
      await api(`preparation/mock/${id}`, {}, 'DELETE');
      await client.invalidateQueries({ queryKey: ['mock-interviews'] });
      router.push('/preparation/interview');
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
      setPending(false);
    }
  };
  return (
    <>
      <PageHeader
        title={mock?.title ?? t('Mock interview')}
        subtitle={mock && `${levelNames[mock.level]} · ${languageNames[mock.language]}`}
      />
      <ErrorNotice error={query.error ?? error} />
      {!mock && !query.error && <p role="status">{t('Loading your preparation…')}</p>}
      {mock?.state === 'finished' && !leave && <MockReportView mock={mock} />}
      {mock && mock.state !== 'finished' && (
        <>
          <MockSession
            key={mock.turns.length}
            mock={mock}
            voice={voice}
            pending={pending}
            send={send}
          />
          <p>
            {/* A full load of the page switches the permission for the microphone. */}
            <a href={voice ? address : `${address}/voice`}>
              {voice ? t('Back to typing') : t('Answer by voice')}
            </a>
          </p>
        </>
      )}
      {mock?.state === 'finished' && !leave && (
        <p>
          <button className="text-button danger" disabled={pending} onClick={() => void remove()}>
            {t('Delete this interview')}
          </button>
        </p>
      )}
    </>
  );
}
function MockSession({
  mock,
  voice,
  pending,
  send,
}: {
  mock: MockInterview;
  voice?: Voice;
  pending: boolean;
  send: (action: string, body?: object) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const ai = useAiTask('interview.turn', mock.id);
  const turn = mock.turns.at(-1);
  const asked = turn && turn.answer === null ? turn : null;
  const [answer, setAnswer] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useUnsavedChanges(!!answer.trim());
  useEffect(() => {
    if (mock.turns.length > 1) title.current?.focus();
  }, [mock.turns.length]);
  const left = Math.max(0, mock.minutes - Math.floor(mock.spentSeconds / 60));
  const reply = async (text: string) => {
    if (await send('answer', { position: asked!.position, answer: text })) setAnswer('');
  };
  if (mock.state === 'paused')
    return (
      <section className="panel next-step">
        <h2>{t('The interview is paused')}</h2>
        <p>{t('Your answers are saved. Time does not count until you continue.')}</p>
        <div className="button-row">
          <button className="button primary" disabled={pending} onClick={() => void send('resume')}>
            {t('Continue interview')}
          </button>
          <button className="button" disabled={pending} onClick={() => void send('finish')}>
            {t('Finish and see the review')}
          </button>
        </div>
      </section>
    );
  return (
    <>
      <section className="panel study-question">
        <p className="question-meta">
          <span className="badge">
            {t('Question {number} of {total}', {
              number: Math.min(mock.turns.length + (asked ? 0 : 1), mock.questionLimit),
              total: mock.questionLimit,
            })}
          </span>
          {asked && <span>{asked.topic}</span>}
          <span>{t('Time left: about {minutes} min', { minutes: left })}</span>
        </p>
        {asked ? (
          <>
            <h2 ref={title} tabIndex={-1} lang={mock.language}>
              {asked.question}
            </h2>
            <ReadAloud text={asked.question} language={mock.language} />
            {voice && (
              <VoiceAnswer
                voice={voice}
                language={mock.language}
                disabled={pending}
                onStart={stopSpeaking}
                onBusy={setSpeaking}
                onText={(text) =>
                  setAnswer((before) => [before.trim(), text].filter(Boolean).join(' '))
                }
              />
            )}
            <Field label={t('Your answer')}>
              <textarea
                rows={7}
                maxLength={10000}
                value={answer}
                disabled={pending}
                onChange={(event) => {
                  stopSpeaking();
                  setAnswer(event.target.value);
                }}
              />
            </Field>
            <div className="button-row">
              <button
                className="button primary"
                disabled={pending || speaking || !answer.trim()}
                onClick={() => void reply(answer)}
              >
                {t('Send answer')}
              </button>
              <button
                className="button"
                disabled={pending || speaking || !!answer.trim()}
                onClick={() => void reply('')}
              >
                {t('I do not know')}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>{t('The next question is coming')}</h2>
            <AiTaskStatus
              ai={ai}
              manual={t('You can continue with your approved questions or finish here.')}
            />
            {!isActiveRun(ai.run) && !ai.loading && (
              <div className="button-row">
                {ai.state === 'ready' && ai.run?.status === 'cancelled' && (
                  <button
                    className="button primary"
                    disabled={pending}
                    onClick={() => void send('next', { mode: 'ai' })}
                  >
                    {t('Ask the next question')}
                  </button>
                )}
                <button
                  className="button"
                  disabled={pending}
                  onClick={() => void send('next', { mode: 'bank' })}
                >
                  {t('Continue without AI')}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      <div className="button-row">
        <button className="button" disabled={pending} onClick={() => void send('pause')}>
          {t('Pause')}
        </button>
        <button
          className="button"
          disabled={pending}
          onClick={async () => {
            const text = t('Finish the interview now? The open question will not be reviewed.');
            if (await ask({ text, action: t('Finish interview') })) void send('finish');
          }}
        >
          {t('Finish interview')}
        </button>
      </div>
      {mock.turns.length > (asked ? 1 : 0) && (
        <details className="panel transcript">
          <summary>{t('Previous questions and answers')}</summary>
          <ol>
            {mock.turns
              .filter((item) => item.answer !== null)
              .map((item) => (
                <li key={item.position} lang={mock.language}>
                  <strong>{item.question}</strong>
                  <p className="description">{item.answer || t('I do not know')}</p>
                </li>
              ))}
          </ol>
        </details>
      )}
    </>
  );
}
