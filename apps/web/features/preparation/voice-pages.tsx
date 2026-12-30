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
import { EnglishPractice } from './english-practice';
import { MockPage } from './mock-page';
import type { Voice } from './voice-answer';

// The only screens that may use the microphone; their addresses have their own headers.
export function VoiceMockPage({ id }: { id: string }) {
  return <MockPage id={id} voice={useVoice()} />;
}
export function VoiceEnglishPractice({ card }: { card: string }) {
  return <EnglishPractice card={card} voice={useVoice()} />;
}
/** The model stays loaded while the screen is open. */
function useVoice(): Voice {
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
  return { recognizer, missing: speech.isSuccess && !model };
}
