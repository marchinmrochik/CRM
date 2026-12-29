import { notFound } from 'next/navigation';
import { VersionPage } from '../../../../../features/resume/version-page';
import { isRecordId } from '../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/resume/versions/[id]'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <VersionPage id={id} />;
}
