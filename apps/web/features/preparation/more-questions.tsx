'use client';
import Link from 'next/link';
import { useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';

/** The quickest way to get questions: with AI when it is available, by hand otherwise. */
export function MoreQuestions({ className }: { className?: string }) {
  const { t } = useLocale();
  const ready = useAiState('questions.generate') === 'ready';
  return (
    <Link
      className={className}
      href={ready ? '/preparation/generate' : '/preparation/questions/new'}
    >
      {ready ? t('Prepare questions with AI') : t('Add question')}
    </Link>
  );
}
