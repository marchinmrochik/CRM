'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Volume2, VolumeX } from 'lucide-react';
import {
  localVoices,
  readingSettings,
  saveReading,
  speak,
  stopSpeaking,
  type ReadingSettings,
} from '../lib/speech-output';
import { useLocale } from './locale';

const supported = () => 'speechSynthesis' in globalThis;
/** The browser gives its voices a little later than the page. */
export function useVoices(language: string) {
  const names = useSyncExternalStore(
    useCallback((changed) => {
      if (!supported()) return () => undefined;
      speechSynthesis.addEventListener('voiceschanged', changed);
      return () => speechSynthesis.removeEventListener('voiceschanged', changed);
    }, []),
    () =>
      supported()
        ? JSON.stringify(localVoices(language).map(({ voiceURI, name }) => ({ voiceURI, name })))
        : '[]',
    () => '[]',
  );
  return JSON.parse(names) as { voiceURI: string; name: string }[];
}
export function useReading() {
  const [settings, setSettings] = useState<ReadingSettings | null>(null);
  useEffect(() => setSettings(readingSettings()), []);
  const change = (value: ReadingSettings) => {
    setSettings(value);
    saveReading(value);
  };
  return [settings, change] as const;
}
/** Reads a new text at once when the owner keeps the sound on, and is silent after it is gone. */
export function ReadAloud({ text, language }: { text: string; language: string }) {
  const { t } = useLocale();
  const [settings, change] = useReading();
  const available = useVoices(language).length > 0;
  const on = !!settings?.on;
  useEffect(() => {
    if (on && available) speak(text, language, readingSettings());
    addEventListener('pagehide', stopSpeaking);
    return () => {
      removeEventListener('pagehide', stopSpeaking);
      stopSpeaking();
    };
  }, [on, available, text, language]);
  if (!settings) return null;
  if (!on)
    return (
      <button
        type="button"
        className="text-button"
        onClick={() => change({ ...settings, on: true })}
      >
        <Volume2 size={16} aria-hidden="true" /> {t('Read questions aloud')}
      </button>
    );
  return (
    <div className="button-row reading">
      {available ? (
        <button
          type="button"
          className="text-button"
          onClick={() => speak(text, language, readingSettings())}
        >
          <Volume2 size={16} aria-hidden="true" /> {t('Repeat')}
        </button>
      ) : (
        <span className="muted">
          {t(
            'This computer has no offline voice for this language, so read the question yourself.',
          )}{' '}
          <Link href="/settings/voice">{t('How to add a voice')}</Link>
        </span>
      )}
      <button
        type="button"
        className="text-button"
        onClick={() => change({ ...settings, on: false })}
      >
        <VolumeX size={16} aria-hidden="true" /> {t('Turn sound off')}
      </button>
    </div>
  );
}
