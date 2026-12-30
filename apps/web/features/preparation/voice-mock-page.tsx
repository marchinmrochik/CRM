'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  bestModel,
  openRecognizer,
  type Recognizer,
  type SpeechState,
} from '../../lib/speech-input';
import { MockPage } from './mock-page';

/** The only screen that may use the microphone. The model stays loaded for the whole interview. */
export function VoiceMockPage({ id }: { id: string }) {
  const speech = useQuery({ queryKey: ['speech'], queryFn: () => api<SpeechState>('speech') });
  const model = bestModel(speech.data)?.id;
  const engine = speech.data?.engine;
  const [recognizer, setRecognizer] = useState<Recognizer | null>(null);
  useEffect(() => {
    if (!engine || !model) return;
    const opened = openRecognizer(engine, model);
    setRecognizer(opened);
    return () => {
      opened.close();
      setRecognizer(null);
    };
  }, [engine, model]);
  return <MockPage id={id} voice={{ recognizer, missing: speech.isSuccess && !model }} />;
}
