import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { systemDirections } from '../apps/api/src/preparation/catalog.data';
import { englishReview } from '../apps/api/src/ai/tasks/english-review';
import { builtInScenarios, wordScenarios } from '../apps/api/src/english/english.data';
import { fitsLevel, personalScenarios } from '../apps/api/src/english/english.domain';
import { profileSchema } from '../apps/api/src/resume.domain';
import { nextCard, type EnglishCard } from '../apps/web/lib/english';

const bullet = (text: string) => ({ id: randomUUID(), text });
const profile = profileSchema.parse({
  name: 'Olena Example',
  headline: 'Backend engineer',
  email: 'olena@example.test',
  phone: '+380 44 123 45 67',
  location: 'Lviv',
  website: '',
  facts: [
    {
      id: randomUUID(),
      kind: 'experience',
      title: 'Engineer',
      approved: true,
      job: {
        company: 'North',
        start: '2020',
        end: '',
        current: true,
        details: '',
        bullets: [bullet('Cut costs by 20%'), bullet('Write to olena@example.test for details')],
      },
    },
    { id: randomUUID(), kind: 'project', title: 'Tracker', text: '• API\n• Queue', approved: true },
    { id: randomUUID(), kind: 'skill', title: 'Backend', text: 'C#, SQL', approved: true },
    { id: randomUUID(), kind: 'project', title: 'Secret draft', text: 'Hidden', approved: false },
  ],
});
describe('English scenarios', () => {
  it('about the owner use approved facts only and leave out contacts', () => {
    const scenarios = personalScenarios(profile);
    expect(scenarios.map(({ prompt }) => prompt)).toEqual([
      'Tell me about yourself.',
      'Tell me about your work as Engineer at North. What were your main results?',
      'Tell me about the project “Tracker”. What was your part in it?',
    ]);
    expect(scenarios[0].points).toContain('Now or most recently: Engineer at North');
    expect(scenarios[0].points).toContain('Backend: C#, SQL');
    expect(scenarios[1].points).toEqual(['Cut costs by 20%', 'Write to … for details']);
    expect(scenarios[2].points).toEqual(['API', 'Queue']);
    expect(JSON.stringify(scenarios)).not.toMatch(/Olena|olena@|44 123|Lviv|Secret|Hidden/);
  });
  it('work without a profile', () => {
    const [introduction, ...others] = personalScenarios(null);
    expect(introduction.points.length).toBeGreaterThan(2);
    expect(others).toEqual([]);
  });
  it('have permanent unique keys and enough cards for each level', () => {
    const all = [...builtInScenarios, ...wordScenarios];
    const keys = all.map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { key, kind, points } of all) {
      expect(key).toMatch(new RegExp(`^${kind}\\.[a-z-]+$`));
      expect(points.length).toBeGreaterThan(1);
    }
    const count = (level: 'B1' | 'B2' | 'C1') =>
      all.filter((item) => fitsLevel(item, level)).length;
    expect(count('B1')).toBeGreaterThan(10);
    expect(count('B2')).toBeGreaterThan(count('B1'));
    expect(count('C1')).toBe(all.length);
  });
  it('give every direction of the catalog words of all levels with a translation', () => {
    for (const { key } of systemDirections) {
      const words = wordScenarios.filter((item) => item.topic === key);
      expect(words.length, key).toBeGreaterThanOrEqual(10);
      expect(new Set(words.map((item) => item.level)), key).toEqual(new Set(['B1', 'B2', 'C1']));
    }
    for (const { translation } of wordScenarios) expect(translation).toMatch(/[а-яё]/i);
  });
  it('continue with what is due, the oldest first, and then with new cards', () => {
    const card = (key: string, state: EnglishCard['state'], dueOn: string | null = null) =>
      ({ key, state, dueOn }) as EnglishCard;
    const cards = [
      card('new', 'new'),
      card('late', 'due', '2026-02-02'),
      card('later', 'later', '2026-03-01'),
      card('oldest', 'due', '2026-02-01'),
    ];
    expect(nextCard(cards)?.key).toBe('oldest');
    expect(nextCard(cards, 'oldest')?.key).toBe('late');
    expect(nextCard([cards[0], cards[2]])?.key).toBe('new');
    expect(nextCard([cards[0], cards[2]], 'new')).toBeUndefined();
  });
});
describe('a check of English', () => {
  const input = {
    level: 'B2' as const,
    explainIn: 'ru' as const,
    answers: [
      { number: 1, question: 'One?', text: 'I has  a team, and it’s big. He go home.' },
      { number: 4, question: 'Two?', text: 'We was late.' },
    ],
  };
  const answers = [
    { number: 1, corrected: 'I have a team, and it is big. He goes home.' },
    { number: 4, corrected: 'We were late.' },
  ];
  const mistake = (quote: string, change: object = {}) => ({
    number: 1,
    kind: 'agreement' as const,
    quote,
    correction: 'corrected',
    explanation: 'Because.',
    ...change,
  });
  const check = (mistakes: ReturnType<typeof mistake>[]) =>
    englishReview.check!({ answers, mistakes }, input).mistakes.map(({ quote }) => quote);
  it('keeps only mistakes that the answer really contains', () => {
    expect(
      check([
        mistake('She have'),
        mistake('We was'),
        mistake('We was', { number: 9 }),
        mistake('“i has a team”'),
        mistake("it's big."),
        mistake('He go', { correction: 'he go' }),
        mistake('He go', { explanation: ' ' }),
      ]),
    ).toEqual(['“i has a team”', "it's big."]);
  });
  it('names at most three of them and each one once', () => {
    expect(
      check([
        mistake('I has'),
        mistake('i  HAS'),
        mistake('We was', { number: 4 }),
        mistake('He go'),
        mistake('a team'),
      ]),
    ).toEqual(['I has', 'We was', 'He go']);
  });
  it('needs a corrected version of every answer', () => {
    expect(() => englishReview.check!({ answers: answers.slice(1), mistakes: [] }, input)).toThrow(
      'corrected version of every answer',
    );
  });
  it('is told to leave the technical side and pronunciation alone', () => {
    const { instructions, data } = englishReview.prompt(input, (text) => text);
    expect(instructions).toContain('never judge pronunciation');
    expect(instructions).toContain('Do not judge whether the answer is technically right');
    expect(data).toMatchObject({ explanationLanguage: 'Russian', level: 'B2' });
  });
});
