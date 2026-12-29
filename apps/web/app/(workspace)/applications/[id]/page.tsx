import { notFound } from 'next/navigation';
import { ApplicationPage } from '../../../../features/applications/application-page';
import { isRecordId } from '../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/applications/[id]'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <ApplicationPage id={id} />;
}
