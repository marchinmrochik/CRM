import { VoiceEnglishPractice } from '../../../../../../features/preparation/voice-pages';

export default async function Page({
  searchParams,
}: PageProps<'/preparation/english/practice/voice'>) {
  const { card } = await searchParams;
  return <VoiceEnglishPractice card={String(card ?? '')} />;
}
