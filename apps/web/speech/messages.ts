export interface SpeechRequest {
  id: number;
  model: string;
  /** Language of the speech, for example `en`. */
  language: string;
  /** One channel, 16,000 samples a second. Without it only the model is loaded. */
  audio?: Float32Array;
}
export type SpeechReply = { id: number; text: string } | { id: number; error: 'model' | 'speech' };
