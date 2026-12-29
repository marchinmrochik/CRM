export const providerIds = ['none', 'openai-api', 'fake'] as const;
export type ProviderId = (typeof providerIds)[number];
export type ProviderStatus = 'ready' | 'needs_model' | 'not_configured';

/** Characters accepted from a provider. Adapters stop reading here, the runner checks again. */
export const MAX_OUTPUT_CHARS = 150_000;

export interface AiRequest {
  task: string;
  instructions: string;
  /** JSON text with the data of the task. It is untrusted and must not be logged. */
  input: string;
  /** JSON Schema of the answer. */
  schema: Record<string, unknown>;
  /** Empty means the default model of the provider. */
  model: string;
  outputTokens: number;
  signal: AbortSignal;
}
/** Returns the parsed answer. Throws `AiError`, or `InvalidAnswer` when the answer is not readable. */
export interface AiProvider {
  /** Must be quick and must not spend a request. */
  status(): ProviderStatus;
  generate(request: AiRequest): Promise<unknown>;
}
export type AiProviders = Partial<Record<ProviderId, AiProvider>>;
