export function interviewDebriefFixture(data: Record<string, unknown>) {
  const { topics, questions } = data as {
    topics: string[];
    questions: { number: number; question: string; answer: string }[];
  };
  return {
    summary: 'Prepared summary of a real interview.',
    questions: questions.map(({ number, question, answer }) => {
      const recorded = answer !== '(not recorded)';
      return {
        number,
        topic: topics.find((name) => question.includes(name)) ?? 'A topic that is not in the list',
        keyPoints: ['The main idea', 'An example'],
        grade: recorded ? 'hard' : null,
        comment: recorded ? 'Prepared comment.' : null,
        better: 'Prepared better answer.',
      };
    }),
  };
}
