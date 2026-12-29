import { notFound } from 'next/navigation';
import { DraftPage } from '../../../../../features/resume/draft-page';
import { isRecordId } from '../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/resume/drafts/[id]'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <DraftPage id={id} />;
}
