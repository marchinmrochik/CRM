import { createHash } from 'node:crypto';
import type { SpeechModel } from './speech.models';

const content = Buffer.from('A synthetic file instead of a model.\n');
/** Used only in a test run: nothing is downloaded and nothing is recognised. */
export const preparedModels: SpeechModel[] = [
  {
    id: 'prepared',
    name: 'Prepared model',
    source: 'https://example.invalid/prepared',
    download: 'https://example.invalid/prepared/files',
    files: [
      {
        path: 'config.json',
        bytes: content.length,
        hash: { sha256: createHash('sha256').update(content).digest('hex') },
      },
    ],
  },
];
export const preparedFetch = (async () => new Response(content)) as typeof fetch;
