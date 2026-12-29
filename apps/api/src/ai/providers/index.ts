import { settings, testRun } from '../../config';
import type { AiProviders, ProviderId } from '../provider';
import type { WorkerAi } from '../routing';
import { fakeProvider } from './fake';
import { noProvider } from './none';
import { OpenAiProvider } from './openai-api';

export const providers: AiProviders = {
  none: noProvider,
  'openai-api': new OpenAiProvider(settings.OPENAI_API_KEY ?? '', settings.OPENAI_MODEL),
  ...(testRun ? { fake: fakeProvider } : {}),
};
export const defaultProvider: ProviderId = (
  { disabled: 'none', openai: 'openai-api', fake: 'fake' } as const
)[settings.AI_PROVIDER];

export const workerAi = (): WorkerAi => ({
  defaultProvider,
  providers: Object.fromEntries(
    Object.entries(providers).map(([id, provider]) => [id, provider.status()]),
  ),
});
