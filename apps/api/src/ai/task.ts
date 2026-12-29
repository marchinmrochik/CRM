import type { z } from 'zod';

/** Shortens one text to `limit` characters. The runner leaves a note in it and tells the owner. */
export type Cut = (text: string, limit: number) => string;

export interface AiTask<I = unknown, O = unknown> {
  id: string;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  /** `data` is everything a provider receives about the owner. Leave out contact details. */
  prompt(input: I, cut: Cut): { instructions: string; data: Record<string, unknown> };
  limits: {
    /** Time for one provider, including the repair attempt. */
    seconds: number;
    /** Characters of `data` after shortening. */
    inputChars: number;
    outputTokens: number;
  };
  /** Domain rules. Returns the output without unusable items or throws `InvalidAnswer`. */
  check?(output: O, input: I): O;
}
export const defineAiTask = <I, O>(task: AiTask<I, O>) => task;
