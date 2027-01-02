'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  fullStackTopics,
  languageNames,
  levelNames,
  type PreparationOverview,
} from '../../lib/preparation';
import { useAction } from '../../components/actions';
import { useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { ManualWays } from './generate-page';
import { GenerationStatus, isUnfinished, useQuestionJob } from './generation-status';
import { overviewQuery, useCatalog, useStudyPlan } from './queries';
import { StudyProgress, WeakQuestions } from './study-progress';
import { StudyToday } from './study-today';
import './preparation.css';

export function PreparationPage() {
  const { t, locale } = useLocale();
  const catalog = useCatalog();
  const overview = useQuery(overviewQuery);
  const { job, send, loading, error: jobError } = useQuestionJob();
  const study = useStudyPlan();
  const plan = study.data?.plan;
  const error = catalog.error ?? overview.error ?? study.error ?? jobError;
  const names = new Map(catalog.data?.technologies.map((item) => [item.id, item.names[locale]]));
  const name = (id: string) => names.get(id) ?? '';
  return (
    <>
      <PageHeader
        title={t('Preparation')}
        subtitle={t('Get ready for interviews at your own pace.')}
      >
        <div className="button-row">
          <Link className="button" href="/preparation/topics">
            {t('What to study')}
          </Link>
          <Link className="button" href="/preparation/plan">
            {t('Study plan')}
          </Link>
        </div>
      </PageHeader>
      <ErrorNotice error={error} />
      {!error && !(catalog.data && overview.data && study.data && !loading) && (
        <p role="status">{t('Loading your preparation…')}</p>
      )}
      {catalog.data && overview.data && study.data && !loading && (
        <>
          {job && isUnfinished(job) && (
            <GenerationStatus
              job={job}
              send={send}
              name={name}
              drafts={overview.data.topics.reduce((sum, topic) => sum + topic.drafts, 0)}
            />
          )}
          {plan && overview.data.topics.length ? (
            <>
              <StudyToday study={study.data} />
              <StudyProgress study={study.data} plan={plan} />
              <WeakQuestions weak={plan.weak} name={name} />
            </>
          ) : (
            !isUnfinished(job) && <NextStep overview={overview.data} name={name} />
          )}
          {!!overview.data.topics.length && <Topics overview={overview.data} name={name} />}
        </>
      )}
    </>
  );
}
interface Props {
  overview: PreparationOverview;
  name: (technologyId: string) => string;
}
function NextStep({ overview, name }: Props) {
  const { t } = useLocale();
  const { topics } = overview;
  const aiState = useAiState('questions.generate');
  const ready = topics.reduce((sum, topic) => sum + topic.ready, 0);
  const step = (title: string, text: string, children: React.ReactNode) => (
    <section className="panel next-step">
      <p className="eyebrow">{t('Next step')}</p>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="button-row">{children}</div>
    </section>
  );
  if (!topics.length)
    return step(
      t('Choose what to study'),
      t(
        'Take the ready set or pick a direction, then the technologies and your level in each of them.',
      ),
      <>
        <ReadySet version={overview.version} />
        <Link className="button" href="/preparation/topics">
          {t('Choose topics')}
        </Link>
      </>,
    );
  if (topics.some((topic) => topic.drafts))
    return step(
      t('Check the draft questions'),
      t('Approve the questions you want to learn. Drafts are not used for studying.'),
      <Link className="button primary" href="/preparation/questions?state=draft">
        {t('Open drafts')}
      </Link>,
    );
  if (!ready)
    return step(
      t('Add questions'),
      t('No questions in your language and at your level yet for: {topics}', {
        topics: topics.map((topic) => name(topic.technologyId)).join(', '),
      }),
      // The main button is known only together with the state of AI.
      aiState && (
        <>
          {aiState === 'ready' && (
            <Link className="button primary" href="/preparation/generate">
              {t('Prepare questions with AI')}
            </Link>
          )}
          <ManualWays primary={aiState !== 'ready'} />
        </>
      ),
    );
  return step(
    t('Make a study plan'),
    t('Choose the date and your minutes a day. Approved questions for your topics: {count}', {
      count: ready,
    }),
    <Link className="button primary" href="/preparation/plan">
      {t('Make a plan')}
    </Link>,
  );
}
/** Chooses everything that a senior full stack developer is asked about. */
function ReadySet({ version }: { version: number }) {
  const { t, locale } = useLocale();
  const catalog = useCatalog();
  const { error, run } = useAction();
  const topics = fullStackTopics.flatMap((key) => {
    const found = catalog.data?.technologies.find((item) => item.key === key && !item.hidden);
    return found ? [{ technologyId: found.id, level: 'senior' as const }] : [];
  });
  return (
    <>
      <button
        className="button primary"
        disabled={!topics.length}
        onClick={() =>
          void run(() => api('preparation/study', { version, language: locale, topics }, 'PUT'))
        }
      >
        {t('Full stack, Senior')}
      </button>
      <ErrorNotice error={error} />
    </>
  );
}
function Topics({ overview, name }: Props) {
  const { t } = useLocale();
  const aiState = useAiState('questions.generate');
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Your topics')}</h2>
        <Link href="/preparation/topics">{t('Change')}</Link>
      </div>
      {overview.language && (
        <p className="muted">
          {t('Questions in: {language}', { language: languageNames[overview.language] })}
        </p>
      )}
      <ul className="topic-list">
        {overview.topics.map(({ technologyId, level, ready, drafts, others }) => (
          <li key={technologyId}>
            <Link href={`/preparation/questions?technologyId=${technologyId}&level=${level}`}>
              {name(technologyId)}
            </Link>
            <span className="badge">{levelNames[level]}</span>
            <span className="topic-counts">
              <span>{t('Approved: {count}', { count: ready })}</span>
              <span>{t('Drafts: {count}', { count: drafts })}</span>
            </span>
            {!ready && !drafts && others > 0 && (
              <Link
                className="topic-others"
                href={`/preparation/questions?technologyId=${technologyId}&language=all`}
              >
                {t('Saved in another language or level: {count}', { count: others })}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {aiState === 'ready' && (
        <p className="more-questions">
          <Link href="/preparation/generate">{t('Prepare more questions with AI')}</Link>
        </p>
      )}
    </section>
  );
}
