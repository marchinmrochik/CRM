// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bestModel,
  isSilent,
  openRecognizer,
  sampleRate,
  startRecording,
  type SpeechState,
} from '../apps/web/lib/speech-input';
import { localVoices, readingSettings, saveReading, speak } from '../apps/web/lib/speech-output';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});
describe('speech input', () => {
  it('uses the most accurate downloaded model', () => {
    const state = (...installed: boolean[]) =>
      ({
        models: installed.map((value, id) => ({ id: String(id), installed: value })),
      }) as SpeechState;
    expect(bestModel(state(true, true))?.id).toBe('1');
    expect(bestModel(state(true, false))?.id).toBe('0');
    expect(bestModel(state(false, false))).toBeUndefined();
    expect(bestModel()).toBeUndefined();
  });
  it('tells silence from a short word', () => {
    const quiet = new Float32Array(sampleRate * 2).map((_, i) => (i % 2 ? 0.001 : -0.001));
    expect(isSilent(new Float32Array())).toBe(true);
    expect(isSilent(quiet)).toBe(true);
    quiet.fill(0.1, sampleRate, sampleRate + sampleRate / 5);
    expect(isSilent(quiet)).toBe(false);
  });
  it('passes answers of the worker to their questions and reports a broken model', async () => {
    let worker!: { onmessage: (event: object) => void; onerror: () => void; terminate: () => void };
    const sent: { id: number; audio?: Float32Array }[] = [];
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = () => undefined;
        onerror = () => undefined;
        terminate = vi.fn();
        constructor() {
          // eslint-disable-next-line @typescript-eslint/no-this-alias
          worker = this;
        }
        postMessage = (message: { id: number }) => sent.push(message);
      },
    );
    const recognizer = openRecognizer('whisper', 'whisper-base');
    expect(sent).toEqual([{ id: 1, model: 'whisper-base', language: 'en' }]);
    const first = recognizer.recognize(new Float32Array(4), 'uk');
    const second = recognizer.recognize(new Float32Array(4), 'uk');
    worker.onmessage({ data: { id: 3, text: 'two' } });
    worker.onmessage({ data: { id: 2, error: 'speech' } });
    await expect(second).resolves.toBe('two');
    await expect(first).rejects.toThrow('The speech could not be recognised.');
    const third = recognizer.recognize(new Float32Array(4), 'uk');
    worker.onerror();
    await expect(third).rejects.toThrow('The speech model did not start.');
    await expect(recognizer.recognize(new Float32Array(4), 'uk')).rejects.toThrow('did not start');
    recognizer.close();
    expect(worker.terminate).toHaveBeenCalled();
  });
  it.each([
    ['NotAllowedError', 'does not allow the microphone'],
    ['NotFoundError', 'No working microphone'],
  ])('explains %s', async (name, message) => {
    vi.stubGlobal('MediaRecorder', class {});
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: () => Promise.reject(new DOMException('', name)) },
    });
    await expect(startRecording()).rejects.toThrow(message);
  });
  it('explains a browser without recording', async () => {
    vi.stubGlobal('navigator', {});
    await expect(startRecording()).rejects.toThrow('This browser cannot record sound here.');
  });
});
describe('reading aloud', () => {
  const voices = [
    { voiceURI: 'cloud', name: 'Cloud', lang: 'en-US', localService: false },
    { voiceURI: 'david', name: 'David', lang: 'en-US', localService: true },
    { voiceURI: 'zira', name: 'Zira', lang: 'en_GB', localService: true },
    { voiceURI: 'irina', name: 'Irina', lang: 'ru-RU', localService: true },
  ] as SpeechSynthesisVoice[];
  it('offers only voices of the language that work offline', () => {
    const names = (language: string) => localVoices(language, voices).map(({ name }) => name);
    expect(names('en')).toEqual(['David', 'Zira']);
    expect(names('ru')).toEqual(['Irina']);
    expect(names('uk')).toEqual([]);
  });
  it('speaks with the chosen voice and speed, and never with a missing one', () => {
    const spoken: { voice?: { name: string }; rate?: number }[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      cancel: () => undefined,
      speak: (item: object) => spoken.push(item),
    });
    speak('Text', 'en', { on: true, speed: 1.15, voices: { en: 'zira' } });
    speak('Text', 'en', { on: true, speed: 1, voices: { en: 'cloud' } });
    speak('Text', 'uk', { on: true, speed: 1, voices: {} });
    expect(spoken.map(({ voice, rate }) => [voice?.name, rate])).toEqual([
      ['Zira', 1.15],
      ['David', 1],
    ]);
  });
  it('keeps the choice in the browser and survives damaged data', () => {
    expect(readingSettings()).toEqual({ on: false, speed: 1, voices: {} });
    saveReading({ on: true, speed: 0.85, voices: { en: 'zira' } });
    expect(readingSettings()).toEqual({ on: true, speed: 0.85, voices: { en: 'zira' } });
    localStorage.setItem('jobhunt.reading', '{"on":1,"speed":99,"voices":{"en":5}}');
    expect(readingSettings()).toEqual({ on: false, speed: 1, voices: {} });
    localStorage.setItem('jobhunt.reading', '{');
    expect(readingSettings()).toEqual({ on: false, speed: 1, voices: {} });
  });
});
