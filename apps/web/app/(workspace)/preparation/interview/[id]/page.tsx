import { notFound } from 'next/navigation';
import { MockPage } from '../../../../../features/preparation/mock-page';
import { isRecordId } from '../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/preparation/interview/[id]'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <MockPage id={id} />;
}
