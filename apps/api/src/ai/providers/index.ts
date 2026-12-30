import { settings, testRun } from '../../config';
import type { AiProviders, ProviderId } from '../provider';
import { demoProvider } from '../../demo/demo.provider';
import { AiError } from '../errors';
import { usable, type WorkerAi } from '../routing';
import { ClaudeCliProvider } from './cli/claude-cli';
import { CodexCliProvider } from './cli/codex-cli';
import { fakeProvider } from './fake';
import { noProvider } from './none';
import { OpenAiProvider } from './openai-api';

// A test run never finds the programs of the computer, so it cannot spend a real request.
const surroundings = testRun ? { env: {}, platform: process.platform } : undefined;
export const providers: AiProviders = {
  none: noProvider,
  'claude-cli': new ClaudeCliProvider(surroundings),
  'codex-cli': new CodexCliProvider(surroundings),
  'openai-api': new OpenAiProvider(settings.OPENAI_API_KEY ?? '', settings.OPENAI_MODEL),
  demo: demoProvider,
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
  versions: Object.fromEntries(
    Object.entries(providers).map(([id, provider]) => [id, provider.version?.() ?? null]),
  ),
});

/**
 * Looks at programs that cannot work now, so an installation or a sign-in is noticed without a
 * restart. One that works is not started again; a failed request shows when that ends.
 */
export async function refreshProviders(all = false) {
  await Promise.all(
    Object.values(providers).map((provider) =>
      all || provider.status() !== 'ready' ? provider.refresh?.() : undefined,
    ),
  );
}

/** One tiny request without any data of the owner. Shows that sign-in and model really work. */
export async function checkConnection(id: ProviderId, model: string, signal: AbortSignal) {
  const provider = providers[id];
  await provider?.refresh?.();
  if (!provider || !usable(provider.status(), model)) throw new AiError('AI_NOT_CONFIGURED');
  const timeout = AbortSignal.timeout(60000);
  await provider
    .generate({
      task: 'connection.check',
      instructions: 'This is a connection check. Return ready as true.',
      input: '{}',
      schema: {
        type: 'object',
        properties: { ready: { type: 'boolean' } },
        required: ['ready'],
        additionalProperties: false,
      },
      model,
      outputTokens: 1000,
      signal: AbortSignal.any([signal, timeout]),
    })
    .catch((error: unknown) => {
      if (timeout.aborted) throw new AiError('AI_TIMEOUT');
      throw error instanceof AiError ? error : new AiError('AI_INVALID_OUTPUT');
    });
}
