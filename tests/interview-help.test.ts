import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { interviewDebrief } from '../apps/api/src/ai/tasks/interview-debrief';
import {
  approvedExamples,
  mainRequirements,
  matchingExamples,
} from '../apps/api/src/interview-help/brief.domain';
import { questionFinder } from '../apps/api/src/preparation/similar-questions';
import { profileSchema } from '../apps/api/src/resume.domain';

const id = () => randomUUID();
const [queue, mail, tracker, hidden] = [id(), id(), id(), id()];
const profile = profileSchema.parse({
  name: 'Olena Example',
  headline: '',
  email: 'olena@example.test',
  phone: '',
  location: '',
  website: '',
  facts: [
    {
      id: id(),
      kind: 'experience',
      title: 'Engineer',
      approved: true,
      job: {
        company: 'North',
        start: '2020',
        end: '2022',
        current: false,
        details: '',
        bullets: [
          { id: queue, text: 'Moved orders to RabbitMQ and .NET 8' },
          { id: mail, text: 'Answered olena@example.test letters' },
        ],
      },
    },
    {
      id: tracker,
      kind: 'project',
      title: 'Tracker',
      text: 'React and TypeScript',
      approved: true,
    },
    { id: hidden, kind: 'project', title: 'Draft', text: 'React everywhere', approved: false },
    { id: id(), kind: 'skill', title: 'Web', text: 'React', approved: true },
  ],
});
describe('the page before an interview', () => {
  it('takes the requirements of the vacancy and not its other lists', () => {
    const text = [
      'We build a shop.',
      'Responsibilities:',
      '- Write code',
      'Requirements:',
      '• 3 years of React',
      '2. RabbitMQ',
      'Good English is a must',
      'We offer:',
      '- Coffee',
    ].join('\n');
    expect(mainRequirements(text)).toEqual([
      '3 years of React',
      'RabbitMQ',
      'Good English is a must',
    ]);
    expect(mainRequirements('Ми пропонуємо:\n- Каву\n\nВимоги\n– Досвід з React')).toEqual([
      'Досвід з React',
    ]);
    expect(mainRequirements('Что мы ожидаем:\n* Знание SQL\nУсловия:\n* Офис')).toEqual([
      'Знание SQL',
    ]);
    expect(mainRequirements('- One\n- Two')).toEqual(['One', 'Two']);
    const asked = [
      'Опыт с Node.js от 3 лет',
      'Готовность работать в офисе с командой',
      'Remote teams: experience in leading them',
      'Budget planning up to 1M USD',
      'C++ and Go',
      'C',
      '5+ years in production',
    ];
    const given = [
      'Удалённо, 2500–3500 USD',
      '$4,000–5,000 per month',
      'до 300 тыс. руб. на руки',
      'Full-time, remote',
      'Зарплата от 3000 €',
      '4700 EUR/month gross',
      '250 000 руб. в месяц',
      '€4k–5k',
      'Полная занятость, гибридный формат',
    ];
    expect(mainRequirements(['Требования:', ...asked, ...given].join('\n- '))).toEqual(asked);
    expect(mainRequirements('Only a story about the company.')).toEqual([]);
    expect(
      mainRequirements(Array.from({ length: 30 }, (_, i) => `- Item ${i}`).join('\n')),
    ).toHaveLength(10);
  });
  it('offers only approved work without contacts, the closest first', () => {
    const examples = approvedExamples(profile);
    expect(examples.map((example) => example.id)).toEqual([queue, mail, tracker]);
    expect(examples[0].title).toBe('Engineer · North');
    expect(JSON.stringify(examples)).not.toContain('olena@');
    expect(matchingExamples(examples, ['React, TypeScript', 'RabbitMQ'])).toEqual([tracker, queue]);
    expect(matchingExamples(examples, ['Cobol'])).toEqual([]);
    expect(approvedExamples(null)).toEqual([]);
  });
});
describe('a known question', () => {
  const find = questionFinder([
    { id: 'closure', wordings: ['What is a closure in JavaScript?'], topicNames: ['JavaScript'] },
    {
      id: 'index',
      wordings: ['Что такое индекс?', 'Зачем нужен индекс в базе данных?'],
      topicNames: ['Базы данных'],
    },
  ]);
  it('is found in other words and not confused with another one', () => {
    expect(find('Explain closures')?.id).toBe('closure');
    expect(find('Для чего нужны индексы?')?.id).toBe('index');
    expect(find('What is a prototype in JavaScript?')).toBeUndefined();
  });
});
describe('the review of a real interview', () => {
  const input = {
    title: 'Engineer',
    level: 'middle' as const,
    explainIn: 'ru' as const,
    topics: ['React', 'SQL'],
    questions: [
      { number: 1, question: 'Keys?', answer: 'Names' },
      { number: 2, question: 'Index?', answer: '' },
    ],
  };
  const answer = (number: number, change: object = {}) => ({
    number,
    topic: 'react',
    keyPoints: [' Identity ', ''],
    grade: 'hard' as const,
    comment: 'Comment',
    better: 'Better',
    ...change,
  });
  it('covers every question and does not grade a missing answer', () => {
    const { questions } = interviewDebrief.check!(
      { summary: ' Summary ', questions: [answer(2, { topic: 'Cobol' }), answer(1), answer(7)] },
      input,
    );
    expect(questions).toEqual([
      { ...answer(1), topic: 'React', keyPoints: ['Identity'] },
      { ...answer(2), topic: null, keyPoints: ['Identity'], grade: null, comment: null },
    ]);
  });
  it('is refused when a question or its key points are missing', () => {
    for (const questions of [[answer(1)], [answer(1), answer(2, { keyPoints: [' '] })]])
      expect(() => interviewDebrief.check!({ summary: '', questions }, input)).toThrow(
        'every question by its number',
      );
  });
});
