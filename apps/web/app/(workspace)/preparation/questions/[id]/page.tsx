import { notFound } from 'next/navigation';
import { QuestionPage } from '../../../../../features/preparation/question-page';
import { isRecordId } from '../../../../../lib/record-id';

export default async function Page({ params }: PageProps<'/preparation/questions/[id]'>) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  return <QuestionPage id={id} />;
}
