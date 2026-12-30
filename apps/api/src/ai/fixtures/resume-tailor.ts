import type { ResumeContent } from '../../resume.domain';
export function resumeTailorFixture(data: Record<string, unknown>) {
  const facts = data.facts as ResumeContent['blocks'];
  const { description } = data.vacancy as { description: string };
  const supported = facts.find((f) => /\bReact\b/i.test(f.text));
  return {
    headline: { factId: facts[0].factId, text: facts[0].title },
    blocks: facts.map(({ factId, text }) => ({ factId, text })),
    requirements: description
      .split(/(?<=[.!?])\s+|\n/)
      .map((v) => v.trim())
      .filter(Boolean)
      .slice(0, 10)
      .map((line) => {
        const match = supported && /\bReact\b/i.test(line) && !line.includes('Kubernetes');
        return {
          quote: line.slice(0, 500),
          kind: 'mandatory',
          state: match ? 'supported' : 'unsupported',
          factIds: match ? [supported!.factId] : [],
        };
      }),
  };
}
