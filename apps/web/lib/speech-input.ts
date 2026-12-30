import type { SpeechReply, SpeechRequest } from '../speech/messages';

export interface SpeechModel {
  id: string;
  name: string;
  source: string;
  bytes: number;
  files: { path: string; bytes: number; hash: string }[];
  installed: boolean;
  /** Bytes received so far while the model is downloaded. */
  received: number | null;
  error: string | null;
}
export interface SpeechState {
  /** `prepared` answers with a fixed text and is used only by tests. */
  engine: 'whisper' | 'prepared';
  models: SpeechModel[];
}
/** The installed model that recognises best: models are listed from the smallest one. */
export const bestModel = (state?: SpeechState) => state?.models.findLast((item) => item.installed);

export const sampleRate = 16000;
export interface Recognizer {
  recognize: (audio: Float32Array, language: string) => Promise<string>;
  close: () => void;
}
/** Loads the model at once, so that the first answer does not wait for it. */
export function openRecognizer(engine: SpeechState['engine'], model: string): Recognizer {
  if (engine === 'prepared')
    return {
      recognize: async () => 'Prepared text of the spoken answer.',
      close: () => undefined,
    };
  const worker = new Worker('/build/speech/worker.js', { type: 'module' });
  const waiting = new Map<number, { done: (text: string) => void; fail: (error: Error) => void }>();
  let last = 0;
  let broken = false;
  const ask = (request: Omit<SpeechRequest, 'id' | 'model'>) =>
    new Promise<string>((done, fail) => {
      if (broken) return fail(new Error(failures.model));
      const id = ++last;
      waiting.set(id, { done, fail });
      worker.postMessage(
        { ...request, id, model } satisfies SpeechRequest,
        request.audio ? [request.audio.buffer as ArrayBuffer] : [],
      );
    });
  worker.onmessage = ({ data }: MessageEvent<SpeechReply>) => {
    const request = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) request?.fail(new Error(failures[data.error]));
    else request?.done(data.text);
  };
  worker.onerror = () => {
    broken = true;
    for (const { fail } of waiting.values()) fail(new Error(failures.model));
    waiting.clear();
  };
  // A model that cannot be loaded is reported when the first answer needs it.
  ask({ language: 'en' }).catch(() => undefined);
  return {
    recognize: (audio, language) => ask({ audio, language }),
    close: () => worker.terminate(),
  };
}
const failures = {
  model: 'The speech model did not start. Reload the page or download the model again.',
  speech: 'The speech could not be recognised. Try again or type the answer.',
};

export interface Recording {
  /** The sound as one channel with 16,000 samples a second. It exists only in memory. */
  finish: () => Promise<Float32Array>;
  cancel: () => void;
}
export async function startRecording(): Promise<Recording> {
  if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined')
    throw new Error('This browser cannot record sound here. Type the answer.');
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    .catch((error: unknown) => {
      throw new Error(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'The browser does not allow the microphone here. Allow it for this page or type the answer.'
          : 'No working microphone was found. Connect one or type the answer.',
      );
    });
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => parts.push(data);
  const stopped = new Promise((done) => (recorder.onstop = done));
  recorder.start();
  const end = () => {
    if (recorder.state !== 'inactive') recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  };
  return {
    cancel: end,
    finish: async () => {
      end();
      await stopped;
      const sound = await new Blob(parts, { type: recorder.mimeType }).arrayBuffer();
      const context = new OfflineAudioContext(1, 1, sampleRate);
      const decoded = await context.decodeAudioData(sound).catch(() => null);
      return decoded ? oneChannel(decoded) : new Float32Array();
    },
  };
}
function oneChannel(sound: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData'>) {
  const mixed = new Float32Array(sound.length);
  for (let channel = 0; channel < sound.numberOfChannels; channel++) {
    const samples = sound.getChannelData(channel);
    for (let i = 0; i < mixed.length; i++) mixed[i] += samples[i] / sound.numberOfChannels;
  }
  return mixed;
}
/** Models invent words for silence, so a recording without a voice is not recognised at all. */
export function isSilent(audio: Float32Array) {
  const frame = sampleRate / 10;
  for (let start = 0; start < audio.length; start += frame) {
    let sum = 0;
    const end = Math.min(start + frame, audio.length);
    for (let i = start; i < end; i++) sum += audio[i] ** 2;
    if (Math.sqrt(sum / (end - start)) > 0.004) return false;
  }
  return true;
}
