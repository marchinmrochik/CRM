/** Every provider with the name that the owner sees. */
export const providerNames = {
  none: 'No AI',
  'claude-cli': 'Claude Code',
  'codex-cli': 'Codex',
  'openai-api': 'OpenAI',
  fake: 'Test provider',
  demo: 'Prepared demo answers',
};
export type ProviderId = keyof typeof providerNames;
export const providerIds = Object.keys(providerNames) as [ProviderId, ...ProviderId[]];
/** Only `ready` and, with a chosen model, `needs_model` can work. */
export type ProviderStatus =
  | 'ready'
  | 'needs_model'
  | 'not_configured'
  /** The other ones belong to programs on this computer. */
  | 'checking'
  | 'not_installed'
  | 'not_signed_in'
  /** The program does not accept the arguments of the adapter. */
  | 'unsupported'
  /** The model would get tools that read files or run commands. */
  | 'unsafe';

/** Characters accepted from a provider. Adapters stop reading here, the runner checks again. */
export const MAX_OUTPUT_CHARS = 150_000;

/** What a request cost the limits of the owner, as the provider counted it. */
export interface AiUsage {
  /** Everything that the model read, with the parts that the provider had remembered. */
  inputTokens: number;
  outputTokens: number;
}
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
  /** Called also for an answer that is not usable: it was paid for. */
  onUsage?: (usage: AiUsage) => void;
}
/** Returns the parsed answer. Throws `AiError`, or `InvalidAnswer` when the answer is not readable. */
export interface AiProvider {
  /** Must be quick and must not spend a request. */
  status(): ProviderStatus;
  generate(request: AiRequest): Promise<unknown>;
  /** Looks again at what can change outside the app. Spends no request. */
  refresh?(): Promise<void>;
  version?(): string | null;
}
/** Adds up the counters that are there. Undefined when the provider counted nothing. */
export function usageOf(input: unknown[], output: unknown): AiUsage | undefined {
  const count = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  const inputTokens = input.reduce<number>((sum, value) => sum + count(value), 0);
  const outputTokens = count(output);
  return inputTokens || outputTokens ? { inputTokens, outputTokens } : undefined;
}
export type AiProviders = Partial<Record<ProviderId, AiProvider>>;
