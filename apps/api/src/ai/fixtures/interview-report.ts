export function interviewReportFixture(data: Record<string, unknown>) {
  const { turns } = data as {
    turns: { position: number; answer: string; keyPoints: { number: number }[] }[];
  };
  return {
    summary: 'Prepared summary of the test provider.',
    turns: turns.map(({ position, answer, keyPoints }) => {
      const strong = answer.includes('strong');
      return {
        position,
        grade: strong ? 'good' : 'hard',
        strength: strong ? 'Prepared strength.' : null,
        missed: strong ? [] : [keyPoints.length],
        better: strong ? null : 'Prepared better answer.',
        repeat: !strong,
      };
    }),
  };
}
