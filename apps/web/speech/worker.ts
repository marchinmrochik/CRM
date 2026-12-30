import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { SpeechReply, SpeechRequest } from './messages';

// Everything comes from this computer: the model through the API, the runtime from the web app.
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/api/v1/speech/models/';
env.useBrowserCache = false;
const { wasm } = env.backends.onnx;
if (!wasm) throw new Error('The WebAssembly runtime is missing.');
wasm.wasmPaths = '/build/speech/';
wasm.numThreads = self.crossOriginIsolated
  ? Math.min(8, Math.max(1, navigator.hardwareConcurrency - 1))
  : 1;

const languages: Record<string, string> = { en: 'english', ru: 'russian', uk: 'ukrainian' };
let loaded: { model: string; speech: Promise<AutomaticSpeechRecognitionPipeline> } | null = null;
function load(model: string) {
  if (loaded?.model !== model)
    loaded = {
      model,
      speech: pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8' }),
    };
  return loaded.speech;
}
const reply = (message: SpeechReply) => self.postMessage(message);
self.onmessage = async ({ data }: MessageEvent<SpeechRequest>) => {
  const { id, model, language, audio } = data;
  let speech: AutomaticSpeechRecognitionPipeline;
  try {
    speech = await load(model);
  } catch {
    loaded = null;
    return reply({ id, error: 'model' });
  }
  if (!audio) return reply({ id, text: '' });
  try {
    const result = await speech(audio, {
      language: languages[language],
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    reply({ id, text: [result].flat()[0].text.trim() });
  } catch {
    reply({ id, error: 'speech' });
  }
};
