import { z } from 'zod';
import {
  contentSchema,
  evidenceProblem,
  profileSchema,
  requirementsSchema,
} from '../../resume.domain';
import { InvalidAnswer } from '../errors';
import { defineAiTask } from '../task';

export const analysisSchema = z
  .object({
    requirements: requirementsSchema,
    suggestions: z
      .array(
        z
          .object({
            id: z.uuid(),
            factId: z.uuid(),
            before: z.string().max(2000),
            after: z.string().min(1).max(2000),
            reason: z.string().min(1).max(500),
          })
          .strict(),
      )
      .max(30),
  })
  .strict();
export const analysisInputSchema = z.object({
  draftId: z.uuid(),
  revision: z.number().int(),
  profileRevision: z.number().int(),
  profile: profileSchema,
  content: contentSchema,
  vacancy: z.object({ description: z.string().max(60000) }),
});

export const resumeAnalysis = defineAiTask({
  id: 'resume.analyze',
  input: analysisInputSchema,
  output: analysisSchema,
  prompt: (input, cut) => ({
    instructions:
      'Analyze vacancy requirements against approved facts only. Never invent experience, technologies, numbers, achievements or employment. Quote requirements verbatim from one continuous passage. Use UUIDs for requirement and suggestion IDs. Suggest text-only rewording for existing blocks without adding claims; before must exactly match current block text. Unsupported requirements must have no factIds. Return no more than 20 requirements and 15 suggestions. Human approval is required.',
    data: {
      facts: input.profile.facts.filter((fact) => fact.approved),
      content: input.content,
      vacancy: { description: cut(input.vacancy.description, 20000) },
    },
  }),
  limits: { seconds: 90, inputChars: 250000, outputTokens: 5000 },
  check(output, input) {
    const ids = new Set<string>(),
      targets = new Set<string>();
    for (const s of output.suggestions) {
      const block = input.content.blocks.find((b) => b.factId === s.factId);
      if (!block || block.text !== s.before || ids.has(s.id) || targets.has(s.factId))
        throw new InvalidAnswer('Suggestions reference invalid or duplicate source blocks.');
      ids.add(s.id);
      targets.add(s.factId);
    }
    const problem = evidenceProblem(
      input.profile,
      input.content,
      output.requirements,
      input.vacancy.description,
    );
    if (problem) throw new InvalidAnswer(problem);
    return output;
  },
});
