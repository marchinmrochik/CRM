import { notFound } from 'next/navigation';
import { VoiceMockPage } from '../../../../../../features/preparation/voice-mock-page';
import { isRecordId } from '../../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/preparation/interview/[id]/voice'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <VoiceMockPage id={id} />;
}
