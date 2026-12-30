/** Numbers the questions after the known ones, so that the next batch brings new questions. */
export function questionsGenerateFixture(data: Record<string, unknown>) {
  const { topic, language, count, existingQuestions } = data as {
    topic: string;
    language: string;
    count: number;
    existingQuestions: string[];
  };
  const text =
    language === 'English'
      ? { question: 'What does part', other: 'Describe part', point: 'The main idea of part' }
      : { question: 'Что делает часть', other: 'Опишите часть', point: 'Главная мысль части' };
  return {
    questions: Array.from({ length: count }, (_, index) => {
      const number = existingQuestions.length + index + 1;
      return {
        subtopic: `${topic} ${number}`,
        wordings: [`${text.question} ${number} (${topic})?`, `${text.other} ${number} (${topic}).`],
        keyPoints: [`${text.point} ${number}`, `${topic} ${number}`],
      };
    }),
  };
}
