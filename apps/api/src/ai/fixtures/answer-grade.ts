export function answerGradeFixture(data: Record<string, unknown>) {
  const { keyPoints } = data as { keyPoints: { number: number }[] };
  const [first, ...others] = keyPoints.map((point) => point.number);
  return {
    grade: others.length ? 'hard' : 'good',
    covered: [first],
    missed: others,
    advice: 'Prepared advice of the test provider.',
  };
}
