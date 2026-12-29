'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Draft } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { DraftEditor } from './draft-editor';
import { RecordPage } from './record-page';

export function DraftPage({ id }: { id: string }) {
  const { t } = useLocale();
  const query = useQuery({
    queryKey: ['resume-draft', id],
    queryFn: () => api<Draft>(`resume-drafts/${id}`),
  });
  return (
    <RecordPage
      query={query}
      loading={t('Loading resume draft…')}
      missing={t('Resume draft not found')}
    >
      {(draft) => <DraftEditor key={draft.revision} draft={draft} />}
    </RecordPage>
  );
}
