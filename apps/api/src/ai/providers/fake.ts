import { AiError, type AiFailureCode } from '../errors';
import { fixtures } from '../fixtures';
import type { AiProvider } from '../provider';
import { isAiTask } from '../tasks';

/** Model names that make the test provider fail in a chosen way. */
const failures: Record<string, AiFailureCode> = {
  unavailable: 'AI_UNAVAILABLE',
  limit: 'AI_LIMIT',
  timeout: 'AI_TIMEOUT',
  refused: 'AI_REFUSED',
  'not-configured': 'AI_NOT_CONFIGURED',
};
/** Deterministic answers for automated tests. It never leaves the process. */
export const fakeProvider: AiProvider = {
  status: () => 'ready',
  async generate({ task, input, model, signal, onUsage }) {
    if (failures[model]) throw new AiError(failures[model]);
    if (model === 'slow')
      await new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new AiError('AI_FAILED')), { once: true }),
      );
    onUsage?.({ inputTokens: 1000, outputTokens: 100 });
    const data = JSON.parse(input) as Record<string, unknown>;
    if (model === 'invalid' || (model === 'invalid-once' && !data.rejectedAnswerProblem))
      return 'not the requested structure';
    if (task === 'connection.check') return { ready: true };
    if (!isAiTask(task)) throw new AiError('AI_FAILED');
    return fixtures[task](data);
  },
};
