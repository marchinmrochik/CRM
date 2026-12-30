/** Asks about the first allowed topic, and once more when the last answer says so. */
export function interviewTurnFixture(data: Record<string, unknown>) {
  const { question, language, allowedTopics, mayFollowUp, turns } = data as {
    question: string;
    language: string;
    allowedTopics: string[];
    mayFollowUp: boolean;
    turns: { topic: string; answer: string }[];
  };
  const last = turns.at(-1);
  const followUp = mayFollowUp && !!last?.answer.includes('follow-up');
  const topic = followUp ? last!.topic : allowedTopics[0];
  const text = language === 'English' ? 'What matters in' : 'Что важно в теме';
  return {
    followUp,
    topic,
    question: `${text} ${topic} (${question})?`,
    keyPoints: ['The main idea', 'An example'],
  };
}
