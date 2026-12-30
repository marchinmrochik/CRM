export function englishReviewFixture(data: Record<string, unknown>) {
  const { answers } = data as { answers: { number: number; text: string }[] };
  const wrong = answers.filter(({ text }) => text.includes('I has'));
  return {
    answers: answers.map(({ number, text }) => ({
      number,
      corrected: text.replaceAll('I has', 'I have'),
    })),
    mistakes: [
      // Never said by the owner, so it must be dropped.
      {
        number: answers[0].number,
        kind: 'other',
        quote: 'a prepared quote that is not in the answer',
        correction: 'nothing',
        explanation: 'Prepared.',
      },
      ...wrong.map(({ number }) => ({
        number,
        kind: 'agreement',
        quote: 'I has',
        correction: 'I have',
        explanation: 'Prepared explanation of the test provider.',
      })),
    ],
  };
}
