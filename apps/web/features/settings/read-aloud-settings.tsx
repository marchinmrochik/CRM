'use client';
import { useEffect } from 'react';
import { useLocale } from '../../components/locale';
import { useReading, useVoices } from '../../components/read-aloud';
import { Field } from '../../components/ui';
import { languageNames } from '../../lib/preparation';
import { speak, speeds, stopSpeaking, type ReadingSettings } from '../../lib/speech-output';

const samples: Record<string, string> = {
  en: 'Tell me about a difficult task that you solved recently.',
  ru: 'Расскажите о сложной задаче, которую вы недавно решили.',
  uk: 'Розкажіть про складну задачу, яку ви нещодавно розвʼязали.',
};
export function ReadAloudSettings() {
  const { t } = useLocale();
  const [settings, change] = useReading();
  useEffect(() => stopSpeaking, []);
  return (
    <section className="panel settings-panel">
      <h2>{t('Listen to questions')}</h2>
      <p className="muted">
        {t(
          'Only voices that work without the internet are listed. The choice is kept in this browser and saved at once.',
        )}
      </p>
      {settings && (
        <>
          <Field label={t('Speed')}>
            <select
              value={settings.speed}
              onChange={(event) => change({ ...settings, speed: Number(event.target.value) })}
            >
              {speeds.map((speed) => (
                <option key={speed} value={speed}>
                  {speed}×
                </option>
              ))}
            </select>
          </Field>
          {Object.entries(languageNames).map(([language, name]) => (
            <LanguageVoice
              key={language}
              language={language}
              name={name}
              settings={settings}
              change={change}
            />
          ))}
        </>
      )}
      <details>
        <summary>{t('How to add a voice')}</summary>
        <p>
          {t(
            'In Windows open Settings, Time and language, Speech, Manage voices, Add voices. Choose the language, wait for the download and restart the browser.',
          )}
        </p>
      </details>
    </section>
  );
}
function LanguageVoice({
  language,
  name,
  settings,
  change,
}: {
  language: string;
  name: string;
  settings: ReadingSettings;
  change: (value: ReadingSettings) => void;
}) {
  const { t } = useLocale();
  const voices = useVoices(language);
  if (!voices.length)
    return (
      <p>
        <strong lang={language}>{name}:</strong> {t('no offline voice on this computer')}
      </p>
    );
  const chosen = settings.voices[language];
  return (
    <div className="voice-choice">
      <Field label={t('Voice: {language}', { language: name })}>
        <select
          value={voices.some((voice) => voice.voiceURI === chosen) ? chosen : voices[0].voiceURI}
          onChange={(event) =>
            change({ ...settings, voices: { ...settings.voices, [language]: event.target.value } })
          }
        >
          {voices.map((voice) => (
            <option key={voice.voiceURI} value={voice.voiceURI}>
              {voice.name}
            </option>
          ))}
        </select>
      </Field>
      <button
        type="button"
        className="button"
        aria-label={t('Listen: {language}', { language: name })}
        onClick={() => speak(samples[language], language, settings)}
      >
        {t('Listen')}
      </button>
    </div>
  );
}
