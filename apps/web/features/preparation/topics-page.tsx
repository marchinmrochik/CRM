'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, type Vacancy } from '../../lib/api';
import {
  languageNames,
  languages,
  levelNames,
  levels,
  topicGroups,
  type Catalog,
  type Level,
  type StudyChoice,
  type StudyTopic,
  type Technology,
} from '../../lib/preparation';
import type { Locale } from '../../lib/translations';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field, Form } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { useCatalog, useStudyChoice } from './queries';
import { TopicDemand } from './topic-demand';
import { VacancyTopics } from './vacancy-topics';
import './preparation.css';

export function TopicsPage() {
  const { t } = useLocale();
  const catalog = useCatalog();
  const choice = useStudyChoice();
  const vacancies = useQuery({
    queryKey: ['vacancies'],
    queryFn: () => api<Vacancy[]>('vacancies'),
  });
  const error = catalog.error ?? choice.error ?? vacancies.error;
  return (
    <>
      <PageHeader
        title={t('What to study')}
        subtitle={t('Choose one or more directions, then technologies and your level in each.')}
      />
      <ErrorNotice error={error} />
      {!error && !(catalog.data && choice.data && vacancies.data) && (
        <p role="status">{t('Loading topics…')}</p>
      )}
      {catalog.data && choice.data && vacancies.data && (
        <ChoiceEditor
          key={choice.data.version}
          catalog={catalog.data}
          vacancies={vacancies.data}
          saved={choice.data}
        />
      )}
    </>
  );
}
function ChoiceEditor({
  catalog,
  vacancies,
  saved,
}: {
  catalog: Catalog;
  vacancies: Vacancy[];
  saved: StudyChoice;
}) {
  const { t, locale } = useLocale();
  const router = useRouter();
  /** Both come from an interview: its vacancy and its day. */
  const params = useSearchParams();
  const until = params.get('until');
  const refresh = useRefresh();
  const [chosen, setChosen] = useState<ReadonlyMap<string, Level>>(
    () => new Map(saved.topics.map((topic) => [topic.technologyId, topic.level])),
  );
  const [chosenLanguage, setLanguage] = useState<Locale | null>(saved.language);
  const language = chosenLanguage ?? locale;
  const savedIds = new Set(saved.topics.map((topic) => topic.technologyId));
  const groups = topicGroups(catalog, savedIds);
  const directions = groups.flatMap(({ direction, technologies }) =>
    direction ? [{ direction, technologies }] : [],
  );
  const shared = groups.find((group) => !group.direction)?.technologies ?? [];
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        directions
          .filter((group) => group.technologies.some((technology) => savedIds.has(technology.id)))
          .map((group) => group.direction.id),
      ),
  );
  const changed =
    chosenLanguage !== saved.language ||
    chosen.size !== saved.topics.length ||
    saved.topics.some((topic) => chosen.get(topic.technologyId) !== topic.level);
  useUnsavedChanges(changed);
  const choose = (id: string, level: Level | null) => {
    const next = new Map(chosen);
    if (level) next.set(id, level);
    else next.delete(id);
    setChosen(next);
  };
  const name = (id: string) =>
    catalog.technologies.find((item) => item.id === id)?.names[locale] ?? '';
  const suggest = (topics: StudyTopic[]) => {
    const added = topics.filter(
      ({ technologyId }) => !shared.some((technology) => technology.id === technologyId),
    );
    const isOpen = ({ technologyId }: StudyTopic, ids: ReadonlySet<string>) =>
      directions.some(
        ({ direction, technologies }) =>
          ids.has(direction.id) &&
          technologies.some((technology) => technology.id === technologyId),
      );
    const next = new Set(open);
    for (const topic of added)
      if (!isOpen(topic, next)) {
        const group = directions.find(({ technologies }) =>
          technologies.some((technology) => technology.id === topic.technologyId),
        );
        if (group) next.add(group.direction.id);
      }
    setOpen(next);
    // A level that the owner already chose stays.
    setChosen(new Map([...topics.map((t) => [t.technologyId, t.level] as const), ...chosen]));
  };
  const toggleDirection = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
    // What the owner no longer sees must not stay chosen.
    const visible = new Set([
      ...shared.map((technology) => technology.id),
      ...directions
        .filter((group) => next.has(group.direction.id))
        .flatMap((group) => group.technologies.map((technology) => technology.id)),
    ]);
    setChosen(new Map([...chosen].filter(([technologyId]) => visible.has(technologyId))));
  };
  return (
    <Form
      submit={t('Save choice')}
      onSubmit={() =>
        api(
          'preparation/study',
          {
            version: saved.version,
            language,
            topics: [...chosen].map(([technologyId, level]) => ({ technologyId, level })),
          },
          'PUT',
        )
      }
      onDone={() => {
        void refresh();
        router.push(
          until ? `/preparation/plan?until=${encodeURIComponent(until)}` : '/preparation',
        );
      }}
    >
      {!!vacancies.length && (
        <VacancyTopics
          vacancies={vacancies}
          initial={params.get('vacancy') ?? ''}
          name={name}
          onSuggest={suggest}
        />
      )}
      <TopicDemand name={name} isChosen={(id) => chosen.has(id)} onAdd={suggest} />
      <fieldset className="panel">
        <legend>{t('Directions')}</legend>
        <div className="choice-chips">
          {directions.map(({ direction }) => (
            <label key={direction.id}>
              <input
                type="checkbox"
                checked={open.has(direction.id)}
                onChange={() => toggleDirection(direction.id)}
              />
              {direction.names[locale]}
            </label>
          ))}
        </div>
        <p className="muted">
          {t('For full stack choose both Backend and Frontend.')}{' '}
          {t('You can add and rename directions and technologies in the settings.')}{' '}
          <Link href="/settings/topics">{t('Study topics')}</Link>
        </p>
      </fieldset>
      {directions
        .filter((group) => open.has(group.direction.id))
        .map(({ direction, technologies }) => (
          <TechnologyChoice
            key={direction.id}
            title={direction.names[locale]}
            technologies={technologies}
            chosen={chosen}
            onChoose={choose}
          />
        ))}
      {!!shared.length && (
        <TechnologyChoice
          title={t('Shared topics')}
          hint={t('Useful with any direction.')}
          technologies={shared}
          chosen={chosen}
          onChoose={choose}
        />
      )}
      <section className="panel settings-field">
        <Field label={t('Language of the questions')}>
          <select value={language} onChange={(event) => setLanguage(event.target.value as Locale)}>
            {languages.map((value) => (
              <option key={value} value={value}>
                {languageNames[value]}
              </option>
            ))}
          </select>
        </Field>
      </section>
      <p role="status">{t('Topics chosen: {count}', { count: chosen.size })}</p>
    </Form>
  );
}
function TechnologyChoice({
  title,
  hint,
  technologies,
  chosen,
  onChoose,
}: {
  title: string;
  hint?: string;
  technologies: Technology[];
  chosen: ReadonlyMap<string, Level>;
  onChoose: (id: string, level: Level | null) => void;
}) {
  const { t, locale } = useLocale();
  return (
    <fieldset className="panel">
      <legend>{title}</legend>
      {hint && <p className="muted">{hint}</p>}
      <ul className="technology-choice">
        {technologies.map(({ id, names }) => {
          const level = chosen.get(id);
          return (
            <li key={id}>
              <label>
                <input
                  type="checkbox"
                  checked={!!level}
                  onChange={() => onChoose(id, level ? null : 'middle')}
                />
                {names[locale]}
              </label>
              {level && (
                <select
                  aria-label={t('Level: {name}', { name: names[locale] })}
                  value={level}
                  onChange={(event) => onChoose(id, event.target.value as Level)}
                >
                  {levels.map((value) => (
                    <option key={value} value={value}>
                      {levelNames[value]}
                    </option>
                  ))}
                </select>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
