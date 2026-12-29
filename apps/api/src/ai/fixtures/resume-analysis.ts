import type { ProfileContent, ResumeContent } from '../../resume.domain';

export function resumeAnalysisFixture(data: Record<string, unknown>) {
  const { facts, content, vacancy } = data as {
    facts: ProfileContent['facts'];
    content: ResumeContent;
    vacancy: { description: string };
  };
  const [block] = content.blocks;
  return {
    requirements: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        quote: vacancy.description.split('\n')[0].slice(0, 200).trim(),
        kind: 'mandatory',
        state: 'supported',
        factIds: [facts[0].id],
      },
    ],
    suggestions: [
      {
        id: '00000000-0000-4000-8000-000000000002',
        factId: block.factId,
        before: block.text,
        after: `Prepared wording: ${block.text}`.slice(0, 2000),
        reason: 'Prepared answer of the test provider.',
      },
    ],
  };
}
