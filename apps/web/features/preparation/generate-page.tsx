'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  languageNames,
  levelNames,
  newQuestions,
  type PreparationOverview,
} from '../../lib/preparation';
import { AiStateNote, useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty, ErrorNotice, Field, Form } from '../../components/ui';
import { GenerationStatus, isUnfinished, useQuestionJob } from './generation-status';
import { overviewQuery, useCatalog } from './queries';
import './preparation.css';

export function GeneratePage() {
  const { t, locale } = useLocale();
  const catalog = useCatalog();
  const overview = useQuery(overviewQuery);
  const { job, loading, send, error: jobError } = useQuestionJob();
  const aiState = useAiState('questions.generate');
  const error = catalog.error ?? overview.error ?? jobError;
  const names = new Map(catalog.data?.technologies.map((item) => [item.id, item.names[locale]]));
  const name = (id: string) => names.get(id) ?? '';
  const topics = overview.data?.topics ?? [];
  return (
    <>
      <PageHeader
        title={t('Prepare questions with AI')}
        subtitle={t('AI writes questions with key points. You choose which of them to learn.')}
      />
      <ErrorNotice error={error} />
      {!error && !(catalog.data && overview.data && !loading && aiState) && (
        <p role="status">{t('Loading your preparation…')}</p>
      )}
      {catalog.data && overview.data && !loading && aiState && (
        <>
          {job && (
            <GenerationStatus
              job={job}
              send={send}
              name={name}
              drafts={topics.reduce((sum, topic) => sum + topic.drafts, 0)}
            />
          )}
          {!isUnfinished(job) &&
            (!topics.length ? (
              <section className="panel">
                <Empty title={t('Choose what to study')}>
                  <Link href="/preparation/topics">{t('Choose topics')}</Link>
                </Empty>
              </section>
            ) : aiState === 'ready' ? (
              <GenerationForm overview={overview.data} name={name} send={send} />
            ) : (
              <>
                <AiStateNote
                  state={aiState}
                  manual={t('You can add questions by hand or import them from a file.')}
                />
                <ManualWays primary />
              </>
            ))}
        </>
      )}
    </>
  );
}
/** The ways to get questions without AI. */
export function ManualWays({ primary = false }: { primary?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="button-row">
      <Link className={`button${primary ? ' primary' : ''}`} href="/preparation/questions/new">
        {t('Add question')}
      </Link>
      <Link className="button" href="/preparation/import">
        {t('Import from a file')}
      </Link>
    </div>
  );
}
function GenerationForm({
  overview: { topics, language },
  name,
  send,
}: {
  overview: PreparationOverview;
  name: (technologyId: string) => string;
  send: ReturnType<typeof useQuestionJob>['send'];
}) {
  const { t, locale } = useLocale();
  // Topics without questions are chosen first; when every topic has some, all of them are.
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => {
    const empty = topics.filter((topic) => !topic.ready && !topic.drafts);
    return new Set((empty.length ? empty : topics).map((topic) => topic.technologyId));
  });
  const [count, setCount] = useState(String(newQuestions.usual));
  const requests = chosen.size * Math.ceil(Number(count) / newQuestions.inOneRequest);
  return (
    <Form
      submit={t('Prepare questions')}
      onSubmit={async () => {
        if (!chosen.size) throw new Error('Choose at least one topic.');
        await send('', {
          language: language ?? locale,
          topics: topics
            .filter((topic) => chosen.has(topic.technologyId))
            .map(({ technologyId, level }) => ({ technologyId, level })),
          count: Number(count),
        });
      }}
    >
      <fieldset className="panel">
        <legend>{t('Topics')}</legend>
        <ul className="technology-choice">
          {topics.map(({ technologyId, level, ready, drafts }) => (
            <li key={technologyId}>
              <label>
                <input
                  type="checkbox"
                  checked={chosen.has(technologyId)}
                  onChange={() => {
                    const next = new Set(chosen);
                    if (!next.delete(technologyId)) next.add(technologyId);
                    setChosen(next);
                  }}
                />
                {name(technologyId)} · {levelNames[level]}
              </label>
              <span className="muted">{t('You have: {count}', { count: ready + drafts })}</span>
            </li>
          ))}
        </ul>
        <p className="muted">
          {t('Questions in: {language}', { language: languageNames[language ?? locale] })} ·{' '}
          <Link href="/preparation/topics">{t('Change topics or language')}</Link>
        </p>
      </fieldset>
      <div className="settings-field">
        <Field label={t('New questions for each topic')}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={newQuestions.most}
            required
            value={count}
            onChange={(event) => setCount(event.target.value)}
          />
        </Field>
        <p className="hint">{t('Requests to AI: about {count}.', { count: requests })}</p>
      </div>
    </Form>
  );
}
