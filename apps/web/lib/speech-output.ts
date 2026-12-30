export interface ReadingSettings {
  on: boolean;
  speed: number;
  /** Chosen voice for a language; without one the first voice of the computer is used. */
  voices: Record<string, string>;
}
export const speeds = [0.7, 0.85, 1, 1.15, 1.3];
const key = 'jobhunt.reading';
const initial: ReadingSettings = { on: false, speed: 1, voices: {} };
/** Voices belong to this browser, so the choice is stored here and not with the data. */
export function readingSettings(): ReadingSettings {
  try {
    const saved = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as Partial<ReadingSettings> | null;
    if (!saved) return initial;
    return {
      on: saved.on === true,
      speed: speeds.includes(saved.speed!) ? saved.speed! : 1,
      voices: Object.fromEntries(
        Object.entries(saved.voices ?? {}).filter(([, name]) => typeof name === 'string'),
      ),
    };
  } catch {
    return initial;
  }
}
export function saveReading(value: ReadingSettings) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The choice then lasts until the page closes.
  }
}
/** Only voices that work without the internet, because other ones send the text away. */
export const localVoices = (language: string, all = speechSynthesis.getVoices()) =>
  all.filter(
    (voice) => voice.localService && voice.lang.toLowerCase().split(/[-_]/)[0] === language,
  );
export function speak(text: string, language: string, settings: ReadingSettings) {
  const voices = localVoices(language);
  const voice = voices.find((item) => item.voiceURI === settings.voices[language]) ?? voices[0];
  speechSynthesis.cancel();
  if (!voice) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = settings.speed;
  speechSynthesis.speak(utterance);
}
export const stopSpeaking = () => {
  if ('speechSynthesis' in globalThis) speechSynthesis.cancel();
};
