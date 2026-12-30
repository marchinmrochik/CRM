import { notFound } from 'next/navigation';
import { BriefPage } from '../../../../../features/applications/interview-brief-page';
import { isRecordId } from '../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/applications/[id]/prepare'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <BriefPage id={id} />;
}
