'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '../../lib/api';
import {
  languageNames,
  levelNames,
  type Catalog,
  type Question,
  type QuestionFilters,
  type QuestionPage,
} from '../../lib/preparation';
import { useAction } from '../../components/actions';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { Badge, Empty, ErrorNotice } from '../../components/ui';

export function QuestionList({
  catalog,
  data: { items, total },
  filters,
  empty,
  onChanged,
}: {
  catalog: Catalog;
  data: QuestionPage;
  filters: QuestionFilters;
  empty: React.ReactNode;
  onChanged: () => void;
}) {
  const { t, locale } = useLocale();
  const { error, run } = useAction();
  const [pending, setPending] = useState(false);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  /** Everything that matches the filters, not only this page. */
  const [everything, setEverything] = useState(false);
  const names = new Map(catalog.technologies.map((item) => [item.id, item.names[locale]]));
  // A question that left the list after a change is no longer marked.
  const ids = items.filter((question) => marked.has(question.id)).map((question) => question.id);
  const pageMarked = ids.length === items.length;
  const count = everything ? total : ids.length;
  const mark = (next: ReadonlySet<string>) => {
    setMarked(next);
    setEverything(false);
  };
  const apply = async (action: 'approve' | 'delete') => {
    if (
      action === 'delete' &&
      !(await ask({
        text: t('Delete the selected questions: {count}?', { count }),
        action: t('Delete'),
        danger: true,
      }))
    )
      return;
    setPending(true);
    await run(async () => {
      await api('preparation/questions/bulk', {
        action,
        target: everything ? { filter: filters, total } : { ids },
      });
      mark(new Set());
      onChanged();
    });
    setPending(false);
  };
  if (!items.length)
    return (
      <section className="panel">
        <Empty title={t('No questions here')}>{empty}</Empty>
      </section>
    );
  return (
    <section className="panel question-panel">
      <div className="bulk-actions">
        <label className="check">
          <input
            type="checkbox"
            checked={pageMarked}
            onChange={() => mark(new Set(pageMarked ? [] : items.map((question) => question.id)))}
          />
          {t('Select all on this page')}
        </label>
        {count > 0 && (
          <>
            <span role="status">{t('Selected: {count}', { count })}</span>
            {pageMarked && !everything && total > items.length && (
              <button className="text-button" onClick={() => setEverything(true)}>
                {t('Select all matching questions: {count}', { count: total })}
              </button>
            )}
            <button
              className="button primary"
              disabled={pending}
              onClick={() => void apply('approve')}
            >
              {t('Approve')}
            </button>
            <button className="button" disabled={pending} onClick={() => void apply('delete')}>
              {t('Delete')}
            </button>
          </>
        )}
      </div>
      <ErrorNotice error={error} />
      {items.some((question) => question.origin === 'ai' && question.state === 'draft') && (
        <p className="muted">{t('AI can be wrong. Check the key points before you approve.')}</p>
      )}
      <ul className="question-list">
        {items.map((question) => (
          <QuestionRow
            key={question.id}
            question={question}
            topic={names.get(question.technologyId) ?? ''}
            marked={everything || marked.has(question.id)}
            onMark={() => {
              const next = new Set(everything ? items.map((item) => item.id) : marked);
              if (!next.delete(question.id)) next.add(question.id);
              mark(next);
            }}
          />
        ))}
      </ul>
    </section>
  );
}
function QuestionRow({
  question,
  topic,
  marked,
  onMark,
}: {
  question: Question;
  topic: string;
  marked: boolean;
  onMark: () => void;
}) {
  const { t } = useLocale();
  const [wording, ...others] = question.wordings;
  return (
    <li>
      <input
        type="checkbox"
        aria-label={t('Select: {question}', { question: wording })}
        checked={marked}
        onChange={onMark}
      />
      <div>
        <Link href={`/preparation/questions/${question.id}`} lang={question.language}>
          {wording}
        </Link>
        <p className="question-meta">
          <Badge value={question.state} />
          <span>{topic}</span>
          <span>{levelNames[question.level]}</span>
          <span>{languageNames[question.language]}</span>
          {question.origin === 'ai' && <span>{t('Prepared by AI')}</span>}
        </p>
        <details>
          <summary>{t('Key points')}</summary>
          <div lang={question.language}>
            {others.map((other) => (
              <p key={other}>{other}</p>
            ))}
            <ul>
              {question.keyPoints.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ul>
          </div>
        </details>
      </div>
    </li>
  );
}
