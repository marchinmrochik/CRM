import { OperationError } from '../operation-error';

type Failure = {
  /** Shown to the owner, so every text needs a translation in the web app. */
  message: string;
  retry: 'automatic' | 'owner' | 'never';
  /** Another provider may succeed where this one failed. */
  fallback: boolean;
};
const failure = (message: string, retry: Failure['retry'], fallback = false): Failure => ({
  message,
  retry,
  fallback,
});
export const aiFailures = {
  AI_OFF: failure('AI is off for this task. You can continue by hand.', 'owner'),
  AI_NOT_CONFIGURED: failure(
    'The AI service is not set up or did not accept the sign-in. Check its key or sign-in, then try again.',
    'owner',
    true,
  ),
  AI_UNAVAILABLE: failure(
    'The AI service cannot be reached. Check the internet connection and try again.',
    'automatic',
  ),
  AI_LIMIT: failure(
    'The AI usage limit is reached. Try again later or continue by hand.',
    'owner',
    true,
  ),
  AI_TIMEOUT: failure('AI did not answer in time. Try again or continue by hand.', 'owner', true),
  AI_INVALID_OUTPUT: failure(
    'The AI answer did not pass the checks and was not used. Try again or continue by hand.',
    'owner',
    true,
  ),
  AI_REFUSED: failure('AI refused this request. You can continue by hand.', 'owner'),
  AI_INPUT_TOO_LONG: failure(
    'There is too much text for one AI request. Shorten it and start again.',
    'never',
  ),
  AI_INPUT_INVALID: failure(
    'The data saved for this AI request is no longer valid. Start it again.',
    'never',
  ),
  AI_FALLBACK_CHANGED: failure(
    'The AI settings changed, so nothing was sent. Check the choice and try again.',
    'owner',
  ),
  AI_FAILED: failure('AI could not complete this request. Try again or continue by hand.', 'owner'),
} satisfies Record<string, Failure>;
export type AiFailureCode = keyof typeof aiFailures;
export const allowsFallback = (code: string | null) =>
  !!code && code in aiFailures && aiFailures[code as AiFailureCode].fallback;

/** Carries only a code and its fixed text. Prompts, answers and provider messages never get in. */
export class AiError extends OperationError {
  constructor(code: AiFailureCode) {
    const { message, retry } = aiFailures[code];
    super(code, message, retry !== 'never', retry === 'automatic');
  }
}
/**
 * The answer broke the contract of the task. The problem is sent back to the provider once
 * and is never logged or stored, because it may quote the answer.
 */
export class InvalidAnswer extends Error {}
