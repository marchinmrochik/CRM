'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { isSilent, startRecording, type Recognizer, type Recording } from '../../lib/speech-input';

/** A longer answer is cut here, because the sound is kept in memory. */
const limitSeconds = 300;
type Step = 'idle' | 'starting' | 'recording' | 'recognizing';
export interface Voice {
  recognizer: Recognizer | null;
  /** No model is downloaded. */
  missing: boolean;
}
export function VoiceAnswer({
  voice,
  language,
  disabled,
  onStart,
  onBusy,
  onText,
}: {
  voice: Voice;
  language: string;
  disabled: boolean;
  onStart: () => void;
  onBusy: (busy: boolean) => void;
  onText: (text: string) => void;
}) {
  const { t } = useLocale();
  const { recognizer } = voice;
  const [step, setStep] = useState<Step>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const recording = useRef<Recording | null>(null);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    const stop = () => {
      recording.current?.cancel();
      recording.current = null;
    };
    addEventListener('pagehide', stop);
    return () => {
      open.current = false;
      removeEventListener('pagehide', stop);
      stop();
    };
  }, []);
  const change = (next: Step) => {
    setStep(next);
    onBusy(next !== 'idle');
  };
  const start = async () => {
    setError(null);
    setSeconds(0);
    onStart();
    change('starting');
    try {
      const started = await startRecording();
      if (!open.current) return started.cancel();
      recording.current = started;
      change('recording');
    } catch (error) {
      if (!open.current) return;
      setError(error as Error);
      change('idle');
    }
  };
  const finish = async () => {
    const current = recording.current;
    if (!current || !recognizer) return;
    recording.current = null;
    change('recognizing');
    try {
      const audio = await current.finish();
      const text = isSilent(audio) ? '' : await recognizer.recognize(audio, language);
      if (!open.current) return;
      if (text) onText(text);
      else setError(new Error('Nothing was heard. Check the microphone and speak closer to it.'));
    } catch (error) {
      if (!open.current) return;
      setError(error as Error);
    }
    change('idle');
  };
  const finishLater = useRef(finish);
  finishLater.current = finish;
  useEffect(() => {
    if (step !== 'recording') return;
    const started = Date.now();
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - started) / 1000);
      setSeconds(passed);
      if (passed >= limitSeconds) void finishLater.current();
    }, 250);
    return () => clearInterval(timer);
  }, [step]);
  if (voice.missing)
    return (
      <p className="info-banner">
        {t('Voice answers need a speech model on this computer.')}{' '}
        <a href="/settings/voice">{t('Download it in Settings')}</a>
      </p>
    );
  return (
    <div className="voice-answer">
      <div className="button-row">
        {step === 'recording' ? (
          <button type="button" className="button recording" onClick={() => void finish()}>
            <Square size={15} aria-hidden="true" />
            {t('Stop and write down')}
          </button>
        ) : (
          <button
            type="button"
            className="button"
            disabled={disabled || !recognizer || step !== 'idle'}
            onClick={() => void start()}
          >
            <Mic size={16} aria-hidden="true" />
            {t('Record the answer')}
          </button>
        )}
        <span role="status">
          {step === 'recording' && <strong>{t('The microphone is on')}</strong>}
          {step === 'recognizing' && t('Writing down your words… This can take a minute.')}
        </span>
        {step === 'recording' && (
          <span aria-hidden="true">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
        )}
      </div>
      <ErrorNotice error={error} />
      <p className="hint">
        {t('The sound stays in this page and is not saved. Correct the text before you send it.')}
      </p>
    </div>
  );
}
