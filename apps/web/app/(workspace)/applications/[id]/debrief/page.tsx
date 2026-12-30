import { notFound } from 'next/navigation';
import { DebriefPage } from '../../../../../features/applications/debrief-page';
import { isRecordId } from '../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/applications/[id]/debrief'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <DebriefPage id={id} />;
}
