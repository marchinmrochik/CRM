import { AiError } from '../errors';
import type { AiProvider } from '../provider';

/** Manual work: the owner turned AI off. */
export const noProvider: AiProvider = {
  status: () => 'ready',
  generate: async () => {
    throw new AiError('AI_OFF');
  },
};
