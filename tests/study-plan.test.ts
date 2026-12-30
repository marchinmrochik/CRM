import { beforeAll, describe, expect, it } from 'vitest';
import {
  dailyLimit,
  dayText,
  describe as describePlan,
  dueDay,
  fits,
  parseDay,
  phases,
  planInput,
  takeTurns,
  today,
  workFor,
  type Card,
  type Plan,
} from '../apps/api/src/preparation/plan.domain';
import {
  loadReview,
  nextWording,
  type Grade,
  type Review,
} from '../apps/api/src/preparation/repetition';
import { dayAfter } from '../apps/web/lib/preparation';
import { formatDay } from '../apps/web/lib/translations';
import { levelInTitle, topicsInText } from '../apps/api/src/preparation/vacancy-topics';
import { systemDirections, systemSharedTopics } from '../apps/api/src/preparation/catalog.data';

let review: Review;
beforeAll(async () => {
  review = await loadReview();
});
const start = parseDay('2027-01-01');
const plan = (change: Partial<Plan> = {}): Plan => ({
  start,
  target: start + 30,
  minutesPerDay: 60,
  minutesPerQuestion: 3,
  questions: 120,
  ...change,
});
/** Studies like the owner would and returns what happened on each day. */
function study(
  { target, ...rest }: Plan,
  answer: (day: number, count: number) => Grade | null = () => 'good',
) {
  const whole = { target, ...rest };
  const cards: (Card & { id: number; days: number[] })[] = [];
  const days = [];
  for (let day = whole.start; day < target; day++) {
    const available = Math.max(0, whole.questions - cards.length);
    const work = workFor(whole, cards, day, { answered: 0, available });
    days.push({ fresh: work.fresh, reviews: work.reviews.length, postponed: work.postponed });
    let count = 0;
    const grade = () => answer(day - whole.start, count++);
    for (const card of work.reviews) {
      const given = grade();
      if (!given) continue;
      const { interval, ...memory } = review(card, day - card.last, given);
      Object.assign(card, memory, { last: day, due: day + interval });
      card.days.push(day);
    }
    for (let index = 0; index < work.fresh; index++) {
      const given = grade();
      if (!given) continue;
      const { interval, ...memory } = review(null, 0, given);
      const id = cards.length;
      cards.push({ ...memory, id, introduced: day, last: day, due: day + interval, days: [day] });
    }
  }
  return { cards, days };
}
const card = (change: Partial<Card> = {}): Card => ({
  stability: 2,
  difficulty: 5,
  introduced: start,
  last: start,
  due: start + 2,
  ...change,
});

describe('calendar days of the owner', () => {
  it('follows the time zone around midnight and clock changes', () => {
    const day = (now: string, zone: string) => dayText(today(new Date(now), zone));
    expect(day('2027-01-01T22:30:00Z', 'Europe/Kyiv')).toBe('2027-01-02');
    expect(day('2027-01-01T22:30:00Z', 'UTC')).toBe('2027-01-01');
    expect(day('2027-01-02T04:30:00Z', 'America/New_York')).toBe('2027-01-01');
    // Clocks in Kyiv move forward in the night to 28 March 2027.
    expect(day('2027-03-27T21:59:59Z', 'Europe/Kyiv')).toBe('2027-03-27');
    expect(day('2027-03-27T22:00:00Z', 'Europe/Kyiv')).toBe('2027-03-28');
    expect(day('2027-03-28T20:59:59Z', 'Europe/Kyiv')).toBe('2027-03-28');
    expect(day('2027-03-28T21:00:00Z', 'Europe/Kyiv')).toBe('2027-03-29');
  });
  it('accepts only real dates and time zones', () => {
    const input = {
      targetDate: '2027-02-28',
      minutesPerDay: 30,
      minutesPerQuestion: 3,
      questions: 10,
      timezone: 'Europe/Kyiv',
    };
    expect(planInput.safeParse(input).success).toBe(true);
    for (const change of [
      { targetDate: '2027-02-30' },
      { targetDate: '' },
      { timezone: 'Mars/Base' },
      { minutesPerDay: 0 },
      { minutesPerQuestion: 0.5 },
      { questions: 0 },
    ])
      expect(planInput.safeParse({ ...input, ...change }).success).toBe(false);
  });
});
describe('plan', () => {
  it('spreads 120 questions in 30 days: 5 new a day for 24 days, then 6 days of repetition', () => {
    expect(phases(plan())).toEqual({
      newDays: 24,
      repetitionDays: 6,
      repetitionStart: start + 24,
    });
    expect(describePlan(plan(), [], start, 0, review)).toEqual({
      daysLeft: 30,
      phase: 'new',
      lastNewDay: '2027-01-24',
      repetitionDays: 6,
      newPerDay: 5,
      fits: true,
      offers: null,
    });
    const { cards, days } = study(plan());
    expect(days.map((day) => day.fresh)).toEqual([...Array(24).fill(5), ...Array(6).fill(0)]);
    expect(days.every((day) => day.fresh + day.reviews <= dailyLimit(plan()))).toBe(true);
    expect(cards).toHaveLength(120);
    // Every question returns in the last six days.
    expect(cards.every((item) => item.days.some((day) => day >= start + 24))).toBe(true);
  });
  it('offers fewer questions, more minutes or a later date, and each of them is enough', () => {
    const tight = plan({ minutesPerDay: 30 });
    const { fits: possible, offers } = describePlan(tight, [], start, 0, review);
    expect(possible).toBe(false);
    if (!offers?.questions || !offers.minutesPerDay || !offers.targetDate)
      throw new Error('Expected three offers');
    const works = (change: Partial<Plan>) => fits({ ...tight, ...change }, [], start, 0, review);
    expect(works({ questions: offers.questions })).toBe(true);
    expect(works({ questions: offers.questions + 1 })).toBe(false);
    expect(works({ minutesPerDay: offers.minutesPerDay })).toBe(true);
    expect(works({ minutesPerDay: offers.minutesPerDay - 5 })).toBe(false);
    expect(works({ target: parseDay(offers.targetDate) })).toBe(true);
    expect(works({ target: parseDay(offers.targetDate) - 1 })).toBe(false);
  });
  it('makes no offer that cannot help', () => {
    const learned = Array.from({ length: 10 }, () => card({ last: start + 1 }));
    const late = plan({ target: start + 10, questions: 600, minutesPerDay: 480 });
    // The days for new questions are over, so more minutes a day cannot add one.
    expect(describePlan(late, learned, start + 9, 0, review).offers).toMatchObject({
      minutesPerDay: null,
    });
    const huge = plan({ questions: 2000, minutesPerDay: 5 });
    expect(describePlan(huge, [], start, 0, review).offers?.targetDate).toBeNull();
  });
  it('handles a plan of one and of two days', () => {
    const one = plan({ target: start + 1, questions: 10, minutesPerDay: 30 });
    expect(describePlan(one, [], start, 0, review)).toMatchObject({
      daysLeft: 1,
      newPerDay: 10,
      repetitionDays: 0,
      fits: true,
    });
    expect(study(one).days).toMatchObject([{ fresh: 10, reviews: 0 }]);
    const two = { ...one, target: start + 2 };
    expect(study(two).days).toMatchObject([
      { fresh: 10, reviews: 0 },
      { fresh: 0, reviews: 10 },
    ]);
  });
  it('introduces every question despite forgotten answers and missed days', () => {
    const seen = (answer: (day: number, count: number) => Grade | null) =>
      study(plan(), answer).cards.length;
    const mixed: Grade[] = ['good', 'forgot', 'hard', 'good', 'easy', 'good', 'hard', 'good'];
    expect(seen((day, count) => mixed[(day + count) % mixed.length])).toBe(120);
    expect(seen(() => 'forgot')).toBe(120);
    expect(seen((day) => (day === 23 ? null : 'good'))).toBe(120);
    // After a missed week every day is full, and the plan says that it does not fit.
    expect(seen((day) => (day >= 18 && day < 25 ? null : 'good'))).toBe(100);
  });
  it('spreads missed days over the days that are left', () => {
    const { cards, days } = study(plan({ minutesPerDay: 90 }), (day) =>
      day >= 4 && day < 8 ? null : 'good',
    );
    expect(days.slice(0, 5).map((day) => day.fresh)).toEqual([5, 5, 5, 5, 5]);
    // 100 questions are left for 16 days.
    expect(days[8].fresh).toBe(7);
    expect(days.slice(24).every((day) => day.fresh === 0)).toBe(true);
    expect(cards).toHaveLength(120);
  });
  it('lets questions that were added later flow into the remaining days', () => {
    const work = (cards: Card[], day: number, available: number) =>
      workFor(plan(), cards, day, { answered: 0, available }).fresh;
    expect(work([], start, 3)).toBe(3);
    expect(work([], start + 1, 0)).toBe(0);
    expect(work([card(), card(), card()], start + 4, 60)).toBe(6);
  });
});
describe('work of one day', () => {
  const small = plan({ minutesPerDay: 10, questions: 48 });
  it('keeps half of the day for new questions, keeps to the minutes and counts the rest', () => {
    const cards = [
      card({ due: start + 3, stability: 9 }),
      card({ due: start + 1, stability: 5 }),
      card({ due: start + 3, stability: 1 }),
      card({ due: start + 9 }),
    ];
    const day = start + 3;
    const work = (answered: number, rest = cards) =>
      workFor(small, rest, day, { answered, available: 10 });
    expect(work(0).reviews).toEqual([cards[1]]);
    expect(work(0)).toMatchObject({ fresh: 2, postponed: { reviews: 2, fresh: 1 } });
    expect(work(2)).toMatchObject({ reviews: [], fresh: 1 });
    expect(work(9)).toMatchObject({ reviews: [], fresh: 0 });
    expect(work(0, cards.slice(3)).fresh).toBe(3);
  });
  it('does not plan more new questions after some were answered today', () => {
    const cards = [card(), card({ introduced: start + 1, last: start + 1, due: start + 3 })];
    // 47 questions for 23 days: 3 today, one of them is done.
    expect(
      workFor(small, cards, start + 1, { answered: 1, available: 10 }).fresh +
        cards.filter((item) => item.introduced === start + 1).length,
    ).toBe(3);
  });
  it('always leaves room for one question', () => {
    expect(dailyLimit(plan({ minutesPerDay: 5, minutesPerQuestion: 30 }))).toBe(1);
  });
  it('lets topics take turns and prefers the one with fewer learned questions', () => {
    const of = (technologyId: string, ...ids: number[]) =>
      ids.map((id) => ({ technologyId, id: `${technologyId}${id}` }));
    const ids = (learned: { technologyId: string }[]) =>
      takeTurns([...of('a', 1, 2, 3), ...of('b', 1)], learned).map((item) => item.id);
    expect(ids([])).toEqual(['a1', 'b1', 'a2', 'a3']);
    expect(ids(of('a', 0))).toEqual(['b1', 'a1', 'a2', 'a3']);
  });
});
describe('repetition', () => {
  it('returns forgotten questions first and easy ones last', () => {
    const first = (grade: Grade) => review(null, 0, grade);
    expect(first('forgot').interval).toBe(1);
    expect(first('good').interval).toBeGreaterThan(first('hard').interval);
    expect(first('easy').interval).toBeGreaterThan(first('good').interval);
    const learned = first('good');
    const next = (grade: Grade) => review(learned, learned.interval, grade);
    expect(next('forgot').interval).toBe(1);
    expect(next('forgot').stability).toBeLessThan(learned.stability);
    expect(next('forgot').difficulty).toBeGreaterThan(learned.difficulty);
    expect(next('hard').interval).toBeGreaterThan(learned.interval);
    expect(next('good').interval).toBeGreaterThan(next('hard').interval);
    expect(next('easy').interval).toBeGreaterThan(next('good').interval);
  });
  it('limits an interval by the target date and spreads the last repetitions', () => {
    const easy = Array.from({ length: 12 }, () => card({ due: start + 40, stability: 40 }));
    const days = easy.map((item, index) => dueDay(plan(), item, index));
    expect(Math.min(...days)).toBe(start + 24);
    expect(Math.max(...days)).toBe(start + 29);
    expect(new Set(days).size).toBe(6);
    // Memory decides when it needs the question earlier.
    expect(dueDay(plan(), card(), 0)).toBe(start + 2);
    // Seen in the last part already: it does not have to return again.
    expect(dueDay(plan(), card({ last: start + 25, due: start + 40 }), 0)).toBe(start + 40);
    // An earlier target date applies to questions that were answered before the change.
    expect(dueDay(plan({ target: start + 10 }), easy[0], 0)).toBe(start + 8);
  });
  it.each(['forgot', 'hard', 'good', 'easy'] as const)(
    'shows every question again before the target date when each answer is %s',
    (grade) => {
      const { cards } = study(plan({ questions: 24, minutesPerDay: 480 }), () => grade);
      expect(cards).toHaveLength(24);
      for (const { days } of cards) {
        expect(days.length).toBeGreaterThan(1);
        expect(days.at(-1)).toBeGreaterThanOrEqual(start + 24);
        expect(days.at(-1)).toBeLessThan(start + 30);
      }
    },
  );
  it.each([
    { wordings: ['One?'], shown: ['One?', 'One?', 'One?'] },
    { wordings: ['One?', 'Two?'], shown: ['One?', 'Two?', 'One?'] },
    { wordings: ['One?', 'Two?', 'Three?'], shown: ['One?', 'Two?', 'Three?', 'One?'] },
  ])('takes the next of $wordings.length wordings', ({ wordings, shown }) => {
    let last: string | null = null;
    expect(shown.map(() => (last = nextWording(wordings, last)))).toEqual(shown);
  });
  it('does not repeat a wording after the list was edited', () => {
    expect(nextWording(['Two?', 'Three?'], 'Two?')).toBe('Three?');
    expect(nextWording(['New?', 'Three?'], 'Two?')).toBe('New?');
  });
});
describe('topics of a vacancy', () => {
  const technologies = [
    ...systemDirections.flatMap((direction) => direction.technologies),
    ...systemSharedTopics,
    { key: 'elixir', names: ['Elixir', 'Эликсир', 'Еліксир'] },
    { key: 'cplusplus', names: ['C++', 'C++', 'C++'] },
  ].map((item) => ({ ...item, id: item.key }));
  it.each([
    ['Node.js, React and TypeScript', ['nodejs', 'react', 'typescript']],
    ['JavaScript only', ['javascript']],
    ['Java 21, Spring Boot', ['java']],
    ['React Native app', ['react-native']],
    ['ASP.NET Core and C#', ['csharp']],
    ['Go developer; you go the extra mile', ['go']],
    ['Let us go. Going places with the rest of the team', []],
    ['Docker, K8s, CI/CD on AWS', ['docker-kubernetes', 'ci-cd', 'aws']],
    ['Опыт с базами данных и английский B2', ['databases', 'english']],
    ['Знання англійської, PostgreSQL', ['databases', 'english']],
    ['Digital agitation', []],
    ['Elixir or C++', ['elixir', 'cplusplus']],
  ])('finds what "%s" names', (text, expected) => {
    expect(topicsInText(text, technologies)).toEqual(expected);
  });
  it('takes the level from the title', () => {
    expect(levelInTitle('Senior Backend Engineer')).toBe('senior');
    expect(levelInTitle('Младший разработчик')).toBe('junior');
    expect(levelInTitle('Backend Engineer')).toBe('middle');
  });
});
it('writes calendar days for the interface', () => {
  expect(dayAfter(1, new Date(2027, 0, 31, 23, 59))).toBe('2027-02-01');
  expect(dayAfter(0, new Date(2027, 11, 5, 0, 0))).toBe('2027-12-05');
  expect(formatDay('en', '2027-02-01')).toBe('1 Feb 2027');
  expect(formatDay('uk', '2027-02-01')).toContain('2027');
});
