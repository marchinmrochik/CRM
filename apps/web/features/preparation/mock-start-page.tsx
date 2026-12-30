'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, type Vacancy } from '../../lib/api';
import {
  languageNames,
  levelNames,
  levels,
  type Catalog,
  type Level,
  type MockInterview,
  type MockSummary,
  type StudyChoice,
  type StudyTopic,
} from '../../lib/preparation';
import { AiStateNote, useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field, Form } from '../../components/ui';
import type { Locale } from '../../lib/translations';
import { useCatalog, useStudyChoice } from './queries';
import { TechnologySelect } from './technology-select';
import './preparation.css';

/** Questions and minutes of one interview. */
const lengths = [
  { questions: 5, minutes: 15 },
  { questions: 8, minutes: 30 },
  { questions: 12, minutes: 45 },
];
export function MockStartPage() {
  const { t } = useLocale();
  const catalog = useCatalog();
  const choice = useStudyChoice();
  const vacancies = useQuery({
    queryKey: ['vacancies'],
    queryFn: () => api<Vacancy[]>('vacancies'),
  });
  const history = useQuery({
    queryKey: ['mock-interviews'],
    queryFn: () => api<MockSummary[]>('preparation/mock'),
  });
  const aiState = useAiState('interview.turn');
  const error = catalog.error ?? choice.error ?? vacancies.error ?? history.error;
  const open = history.data?.find((item) => item.state !== 'finished');
  return (
    <>
      <PageHeader
        title={t('Mock interview')}
        subtitle={t('Questions one by one, like in a real interview. The review comes at the end.')}
      />
      <ErrorNotice error={error} />
      {!error && !(catalog.data && choice.data && vacancies.data && history.data && aiState) && (
        <p role="status">{t('Loading your preparation…')}</p>
      )}
      {open && (
        <section className="panel next-step">
          <p className="eyebrow">{t('Unfinished interview')}</p>
          <h2>{open.title}</h2>
          <p>{t('Answered: {count}', { count: open.answered })}</p>
          <div className="button-row">
            <Link className="button primary" href={`/preparation/interview/${open.id}`}>
              {t('Continue interview')}
            </Link>
          </div>
        </section>
      )}
      {catalog.data && choice.data && vacancies.data && aiState && (
        <StartForm
          catalog={catalog.data}
          choice={choice.data}
          vacancies={vacancies.data}
          withAi={aiState === 'ready'}
          note={
            <AiStateNote
              state={aiState}
              manual={t('The interview then uses your approved questions.')}
            />
          }
        />
      )}
      {!!history.data?.length && <History items={history.data} />}
    </>
  );
}
function StartForm({
  catalog,
  choice,
  vacancies,
  withAi,
  note,
}: {
  catalog: Catalog;
  choice: StudyChoice;
  vacancies: Vacancy[];
  withAi: boolean;
  note: React.ReactNode;
}) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [vacancyId, setVacancyId] = useState('');
  const [topics, setTopics] = useState<string[]>(choice.topics.map((item) => item.technologyId));
  const [level, setLevel] = useState<Level>(choice.topics[0]?.level ?? 'middle');
  const [language, setLanguage] = useState<Locale>(choice.language ?? locale);
  const [own, setOwn] = useState(false);
  const [reviewEnglish, setReviewEnglish] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const name = (id: string) =>
    catalog.technologies.find((item) => item.id === id)?.names[locale] ?? '';
  const chooseVacancy = async (id: string) => {
    setVacancyId(id);
    setError(null);
    if (!id) return;
    try {
      const found = await api<StudyTopic[]>(`preparation/vacancies/${id}/topics`);
      setTopics(found.map((topic) => topic.technologyId));
      if (found.length) setLevel(found[0].level);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
  };
  return (
    <Form
      submit={t('Start interview')}
      onSubmit={async (data) => {
        const length = lengths[Number(data.get('length'))];
        const { id } = await api<MockInterview>('preparation/mock', {
          mode: withAi && !own ? 'ai' : 'bank',
          vacancyId: vacancyId || null,
          technologyIds: topics,
          level,
          language,
          reviewEnglish: language === 'en' && reviewEnglish,
          ...length,
        });
        router.push(`/preparation/interview/${id}`);
      }}
    >
      <section className="panel settings-field">
        {note}
        <Field label={t('Vacancy (optional)')}>
          <select value={vacancyId} onChange={(event) => void chooseVacancy(event.target.value)}>
            <option value="">{t('Without a vacancy')}</option>
            {vacancies.map((vacancy) => (
              <option key={vacancy.id} value={vacancy.id}>
                {vacancy.title} · {vacancy.company.name}
              </option>
            ))}
          </select>
        </Field>
        <ErrorNotice error={error} />
        <h2>{t('Topics')}</h2>
        {topics.length ? (
          <ul className="chosen-topics">
            {topics.map((id) => (
              <li key={id}>
                {name(id)}
                <button
                  type="button"
                  className="text-button"
                  aria-label={t('Remove topic: {name}', { name: name(id) })}
                  onClick={() => setTopics(topics.filter((item) => item !== id))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            {vacancyId && withAi && !own
              ? t('No topics chosen: questions follow the text of the vacancy.')
              : t('Choose at least one topic.')}
          </p>
        )}
        <Field label={t('Add topic')}>
          <TechnologySelect
            catalog={catalog}
            empty={t('Choose a topic')}
            value=""
            onChange={(event) => {
              const id = event.target.value;
              if (id && !topics.includes(id) && topics.length < 20) setTopics([...topics, id]);
            }}
          />
        </Field>
        <div className="form-row">
          <Field label={t('Level')}>
            <select value={level} onChange={(event) => setLevel(event.target.value as Level)}>
              {levels.map((value) => (
                <option key={value} value={value}>
                  {levelNames[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Language of the interview')}>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value as Locale)}
            >
              {Object.entries(languageNames).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Length')}>
            <select name="length" defaultValue="1">
              {lengths.map(({ questions, minutes }, index) => (
                <option key={questions} value={index}>
                  {t('{questions} questions, up to {minutes} min', { questions, minutes })}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {language === 'en' && (
          <label className="check">
            <input
              type="checkbox"
              checked={reviewEnglish}
              onChange={(event) => setReviewEnglish(event.target.checked)}
            />
            {t('Offer a separate check of my English at the end')}
          </label>
        )}
        {withAi && (
          <label className="check">
            <input
              type="checkbox"
              checked={own}
              onChange={(event) => setOwn(event.target.checked)}
            />
            {t('Use only my approved questions, without AI')}
          </label>
        )}
      </section>
    </Form>
  );
}
function History({ items }: { items: MockSummary[] }) {
  const { t, date } = useLocale();
  const states = { active: t('In progress'), paused: t('Paused'), finished: t('Finished') };
  return (
    <section className="panel">
      <h2>{t('Your interviews')}</h2>
      <ul className="topic-list">
        {items.map((item) => (
          <li key={item.id}>
            <Link href={`/preparation/interview/${item.id}`}>{item.title}</Link>
            <span className="badge">{levelNames[item.level]}</span>
            <span className="topic-counts">
              <span>{date(item.createdAt)}</span>
              <span>{t('Answered: {count}', { count: item.answered })}</span>
              <span>{states[item.state]}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
