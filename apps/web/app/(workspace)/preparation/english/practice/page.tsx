import { EnglishPractice } from '../../../../../features/preparation/english-practice';

export default async function Page({ searchParams }: PageProps<'/preparation/english/practice'>) {
  const { card } = await searchParams;
  return <EnglishPractice card={String(card ?? '')} />;
}
