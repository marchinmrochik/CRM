import type { Scenario } from './english.domain';
import { directionWords, generalWords, type Word } from './words.data';

/** A key is permanent, because the repetition of a card belongs to it. The texts may change. */
const entry = (
  key: string,
  kind: Scenario['kind'],
  level: Scenario['level'],
  prompt: string,
  ...points: string[]
): Scenario => ({ key: `${kind}.${key}`, kind, level, prompt, points });
const recruiter = (key: string, level: Scenario['level'], prompt: string, ...points: string[]) =>
  entry(key, 'recruiter', level, prompt, ...points);
const behavioural = (key: string, level: Scenario['level'], prompt: string, ...points: string[]) =>
  entry(key, 'behavioural', level, prompt, ...points);
export const builtInScenarios: Scenario[] = [
  recruiter(
    'why-change',
    'B1',
    'Why are you looking for a new job?',
    'A reason about growth, tasks or the product',
    'Nothing bad about the current company',
    'What you want to do next',
  ),
  recruiter(
    'salary',
    'B1',
    'What are your salary expectations?',
    'A range and the currency, per month or per year, before or after tax',
    'What the range depends on',
    'A question about the budget for the role',
  ),
  recruiter(
    'notice',
    'B1',
    'When can you start, and what is your notice period?',
    'The length of the notice period',
    'The earliest date',
    'Whether it can change',
  ),
  recruiter(
    'remote',
    'B1',
    'How do you organise your day when you work remotely?',
    'Working hours and time zone',
    'How you stay in touch with the team',
    'How you report progress and problems',
  ),
  recruiter(
    'company',
    'B2',
    'What do you know about our company, and why does this role interest you?',
    'One fact about the product or the market',
    'What in the vacancy fits your experience',
    'What you would like to learn or build there',
  ),
  recruiter(
    'questions',
    'B2',
    'Do you have any questions for us?',
    'A question about the team and its process',
    'A question about the tasks of the first months',
    'A question about the next steps of the selection',
  ),
  recruiter(
    'counter-offer',
    'C1',
    'Your current company makes you a better offer. What would you do?',
    'What matters to you besides money',
    'How you make such a decision',
    'An honest and polite answer without a promise you cannot keep',
  ),
  behavioural(
    'conflict',
    'B1',
    'Tell me about a disagreement with a colleague. How did you solve it?',
    'The situation in one or two sentences',
    'What you did and said',
    'The result and what you learned',
  ),
  behavioural(
    'mistake',
    'B1',
    'Tell me about a mistake you made at work.',
    'What happened and how it was noticed',
    'How you fixed it',
    'What you changed so that it does not happen again',
  ),
  behavioural(
    'deadline',
    'B1',
    'Tell me about a time when you could not meet a deadline.',
    'Why the plan did not work',
    'When and how you told the others',
    'What was delivered in the end',
  ),
  behavioural(
    'learning',
    'B1',
    'How did you learn a new technology quickly?',
    'Why you needed it',
    'The steps you took',
    'What you built with it',
  ),
  behavioural(
    'proud',
    'B1',
    'What work are you most proud of?',
    'The problem and who had it',
    'Your own part',
    'A result, with a number if you have one',
  ),
  behavioural(
    'feedback',
    'B2',
    'Tell me about critical feedback you received.',
    'What the feedback was',
    'How you reacted',
    'What you do differently now',
  ),
  behavioural(
    'priorities',
    'B2',
    'Everything is urgent. How do you choose what to do first?',
    'How you find out the real impact',
    'Whom you talk to',
    'An example from your work',
  ),
  behavioural(
    'unclear',
    'B2',
    'What do you do when the requirements are not clear?',
    'The questions you ask first',
    'A small version or a written summary to check the idea',
    'How you handle later changes',
  ),
  behavioural(
    'legacy',
    'B2',
    'How would you improve an old system that nobody wants to touch?',
    'How you find out what it does',
    'Tests or monitoring before a change',
    'Small steps and a way back',
  ),
  behavioural(
    'influence',
    'C1',
    'Tell me about a time when you convinced a team to change its approach.',
    'What the team did before and why',
    'Your arguments and the evidence',
    'The doubts you heard and how you answered them',
    'The outcome',
  ),
  behavioural(
    'trade-off',
    'C1',
    'Describe a technical decision with a serious trade-off. Would you decide the same way today?',
    'The options',
    'What you gave up and why',
    'How it turned out',
    'What you would change now',
  ),
];

const word =
  (topic?: string) =>
  ([key, level, text, translation, meaning, example]: Word): Scenario => ({
    ...entry(
      topic ? `${topic}-${key}` : key,
      'vocabulary',
      level,
      `Explain “${text}” in your own words and give an example.`,
      meaning,
      example,
    ),
    translation,
    ...(topic && { topic }),
  });
/** Words with a topic are for those who study this direction. */
export const wordScenarios: Scenario[] = [
  ...generalWords.map(word()),
  ...Object.entries(directionWords).flatMap(([topic, words]) => words.map(word(topic))),
];
