'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api } from '../../lib/api';
import {
  languageNames,
  languages,
  levelNames,
  levels,
  questionQuery,
  questionStates,
  type Catalog,
  type QuestionFilters,
  type QuestionPage,
} from '../../lib/preparation';
import { isRecordId } from '../../lib/record-id';
import { useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { useCatalog, useStudyChoice } from './queries';
import { QuestionList } from './question-list';
import { TechnologySelect } from './technology-select';
import './preparation.css';

/** `language` is "all" for every language and empty for the language of study. */
type ListFilters = QuestionFilters & { page: number };
function readFilters(params: URLSearchParams): ListFilters {
  const one = (name: string, values: readonly string[]) => {
    const value = params.get(name) ?? '';
    return values.includes(value) ? value : '';
  };
  const technologyId = params.get('technologyId') ?? '';
  return {
    q: (params.get('q') ?? '').slice(0, 200),
    technologyId: isRecordId(technologyId) ? technologyId : '',
    level: one('level', levels),
    language: one('language', [...languages, 'all']),
    state: one('state', questionStates),
    page: Math.min(100000, Math.max(1, Math.trunc(Number(params.get('page'))) || 1)),
  };
}
export function QuestionsPage() {
  const { t } = useLocale();
  const catalog = useCatalog();
  const choice = useStudyChoice();
  const aiState = useAiState('questions.generate');
  const error = catalog.error ?? choice.error;
  return (
    <>
      <PageHeader
        title={t('Questions')}
        subtitle={t('Only approved questions are used for studying.')}
      >
        <div className="button-row">
          {aiState === 'ready' && (
            <Link className="button" href="/preparation/generate">
              {t('Prepare with AI')}
            </Link>
          )}
          <Link className="button" href="/preparation/import">
            {t('Import and export')}
          </Link>
          <Link className="button primary" href="/preparation/questions/new">
            <Plus size={17} aria-hidden="true" />
            {t('Add question')}
          </Link>
        </div>
      </PageHeader>
      <ErrorNotice error={error} />
      {catalog.data && choice.data ? (
        <FilteredQuestions catalog={catalog.data} studyLanguage={choice.data.language} />
      ) : (
        !error && <p role="status">{t('Loading questions…')}</p>
      )}
    </>
  );
}
function FilteredQuestions({
  catalog,
  studyLanguage,
}: {
  catalog: Catalog;
  studyLanguage: string | null;
}) {
  const { t, locale, label } = useLocale();
  const params = useSearchParams();
  const fromAddress = useMemo(() => readFilters(new URLSearchParams(params)), [params]);
  const [current, setCurrent] = useState(fromAddress);
  const toolbar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // While the owner types, the address follows the field and not the other way round.
    if (!toolbar.current?.contains(document.activeElement)) setCurrent(fromAddress);
  }, [fromAddress]);
  const { page, ...inAddress } = current;
  const language = inAddress.language || studyLanguage || locale;
  const filters = { ...inAddress, language: language === 'all' ? '' : language };
  const query = questionQuery(filters);
  const change = (patch: Partial<ListFilters>) => {
    const next = { ...current, page: 1, ...patch };
    setCurrent(next);
    const { page, ...rest } = next;
    const address = new URLSearchParams(questionQuery(rest));
    if (page > 1) address.set('page', String(page));
    history.replaceState(null, '', address.size ? `?${address}` : location.pathname);
  };
  const questions = useQuery({
    queryKey: ['questions', query, page],
    queryFn: () => api<QuestionPage>(`preparation/questions?${query}&page=${page}`),
    placeholderData: keepPreviousData,
  });
  const total = questions.data?.total ?? 0;
  const filtered = !!(filters.q || filters.technologyId || filters.level || filters.state);
  return (
    <>
      <div className="toolbar question-filters" ref={toolbar}>
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input
            aria-label={t('Search questions')}
            placeholder={t('Search questions')}
            maxLength={200}
            value={current.q}
            onChange={(event) => change({ q: event.target.value })}
          />
        </label>
        <TechnologySelect
          catalog={catalog}
          empty={t('All topics')}
          aria-label={t('Topic')}
          value={current.technologyId}
          onChange={(event) => change({ technologyId: event.target.value })}
        />
        <select
          aria-label={t('Level')}
          value={current.level}
          onChange={(event) => change({ level: event.target.value })}
        >
          <option value="">{t('All levels')}</option>
          {levels.map((value) => (
            <option key={value} value={value}>
              {levelNames[value]}
            </option>
          ))}
        </select>
        <select
          aria-label={t('Question language')}
          value={language}
          onChange={(event) => change({ language: event.target.value })}
        >
          <option value="all">{t('All languages')}</option>
          {languages.map((value) => (
            <option key={value} value={value}>
              {languageNames[value]}
            </option>
          ))}
        </select>
        <select
          aria-label={t('State')}
          value={current.state}
          onChange={(event) => change({ state: event.target.value })}
        >
          <option value="">{t('All states')}</option>
          {questionStates.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </div>
      <ErrorNotice error={questions.error} />
      {questions.isPending && <p role="status">{t('Loading questions…')}</p>}
      {questions.data && (
        <>
          <QuestionList
            key={`${query} ${page}`}
            catalog={catalog}
            data={questions.data}
            filters={filters}
            onChanged={() => change({ page: 1 })}
            empty={
              filtered || filters.language ? (
                <button
                  className="text-button"
                  onClick={() =>
                    change({ q: '', technologyId: '', level: '', state: '', language: 'all' })
                  }
                >
                  {t('Show all questions')}
                </button>
              ) : (
                <Link href="/preparation/import">{t('Import from a file')}</Link>
              )
            }
          />
          {total > 0 && (
            <div className="pagination question-pages">
              <span>{t('Questions: {count} · Page {page}', { count: total, page })}</span>
              <a className="button" href={`/api/v1/preparation/questions/export?${query}`} download>
                {t('Export this list ↓')}
              </a>
              <button
                className="button"
                disabled={page <= 1}
                onClick={() => change({ page: page - 1 })}
              >
                {t('Previous')}
              </button>
              <button
                className="button"
                disabled={page * questions.data.pageSize >= total}
                onClick={() => change({ page: page + 1 })}
              >
                {t('Next')}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
