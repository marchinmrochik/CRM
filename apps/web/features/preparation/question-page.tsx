'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { Question } from '../../lib/preparation';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { useCatalog, useStudyChoice } from './queries';
import { QuestionEditor } from './question-editor';
import './preparation.css';

export function NewQuestionPage() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const refresh = useRefresh();
  const catalog = useCatalog();
  const choice = useStudyChoice();
  const topic = choice.data?.topics[0];
  return (
    <Frame title={t('New question')} error={catalog.error ?? choice.error}>
      {catalog.data && choice.data && (
        <QuestionEditor
          catalog={catalog.data}
          initial={{
            technologyId: topic?.technologyId ?? '',
            level: topic?.level ?? 'middle',
            language: choice.data.language ?? locale,
            state: 'approved',
            wordings: [''],
            keyPoints: [],
            sourceUrl: null,
          }}
          onSave={(content) => api<Question>('preparation/questions', content)}
          onSaved={(question) => {
            void refresh();
            router.push(`/preparation/questions?language=${question.language}`);
          }}
        />
      )}
    </Frame>
  );
}
export function QuestionPage({ id }: { id: string }) {
  const { t } = useLocale();
  const router = useRouter();
  const refresh = useRefresh();
  const catalog = useCatalog();
  const query = useQuery({
    queryKey: ['question', id],
    queryFn: () => api<Question>(`preparation/questions/${id}`),
  });
  const [saved, setSaved] = useState(false);
  const question = query.data;
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <NotFound
        title={t('Question not found')}
        href="/preparation/questions"
        action={t('Back to questions')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  return (
    <Frame title={t('Question')} error={catalog.error ?? query.error}>
      {catalog.data && question && (
        <QuestionEditor
          key={question.version}
          catalog={catalog.data}
          initial={question}
          saved={saved}
          onSave={(content) =>
            api<Question>(
              `preparation/questions/${id}`,
              { ...content, version: question.version },
              'PUT',
            )
          }
          onSaved={() => {
            setSaved(true);
            void refresh();
          }}
          onDelete={async () => {
            await api(`preparation/questions/${id}`, {}, 'DELETE');
            router.push('/preparation/questions');
          }}
        />
      )}
    </Frame>
  );
}
function Frame({
  title,
  error,
  children,
}: {
  title: string;
  error: Error | null;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <>
      <div className="back-links">
        <Link href="/preparation/questions">{t('← All questions')}</Link>
      </div>
      <PageHeader title={title} />
      <ErrorNotice error={error} />
      {children || (!error && <p role="status">{t('Loading question…')}</p>)}
    </>
  );
}
