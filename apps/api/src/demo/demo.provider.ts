import type { AiTaskId } from '../ai/tasks';
import { AiError } from '../ai/errors';
import type { AiProvider } from '../ai/provider';
import type { ResumeContent } from '../resume.domain';
import { demoFactId, demoVacancies } from './demo.data';

type Data = Record<string, unknown>;
const vacancyIn = (text: string) =>
  Object.values(demoVacancies).find(({ mark }) => mark.test(text.slice(0, 300))) ??
  demoVacancies.fullstack;

const words = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).map((word) => word.slice(0, 6)));
/** Key points that share enough words with the answer. A stand-in for the judgement of AI. */
function compare(points: { number: number; text: string }[], answer: string) {
  const said = words(answer);
  const covered = points
    .filter(({ text }) => {
      const wanted = [...words(text)];
      return wanted.filter((word) => said.has(word)).length >= Math.max(1, wanted.length / 3);
    })
    .map(({ number }) => number);
  const missed = points.map(({ number }) => number).filter((number) => !covered.includes(number));
  const share = covered.length / Math.max(1, points.length);
  const grade = share >= 0.8 ? 'easy' : share >= 0.5 ? 'good' : share > 0 ? 'hard' : 'forgot';
  return { covered, missed, grade };
}
const summaries: Record<string, string> = {
  English:
    'A demo review: it compares the words of your answers with the key points. Real AI judges the meaning.',
  Russian:
    'Демо-разбор: он сравнивает слова ответов с главными мыслями. Настоящий ИИ оценивает смысл.',
};
const answers: Partial<Record<AiTaskId, (data: Data) => unknown>> = {
  'vacancy.parse': ({ description }) => {
    const { title, company, level, stack, salary } = vacancyIn(String(description));
    return {
      title,
      company,
      level,
      location: 'Remote',
      stack,
      stopConditions: [],
      workMode: 'remote',
      salary: { amount: salary, currency: 'EUR', period: 'month' },
    };
  },
  'resume.tailor': ({ vacancy, facts }) => {
    const { headline, blocks, requirements } = vacancyIn((vacancy as { title: string }).title);
    const known = new Set((facts as ResumeContent['blocks']).map((fact) => fact.factId));
    return {
      headline: { factId: demoFactId(headline.fact), text: headline.text },
      blocks: blocks
        .map(([fact, text]) => ({ factId: demoFactId(fact), text }))
        .filter(({ factId }) => known.has(factId)),
      requirements: requirements.map(({ quote, facts: proof, state }) => ({
        quote,
        kind: 'mandatory',
        state: proof.length ? (state ?? 'supported') : 'unsupported',
        factIds: proof.map(demoFactId),
      })),
    };
  },
  'letter.draft': ({ vacancy }) => ({
    text: vacancyIn((vacancy as { title: string }).title).letter,
  }),
  'message.read': ({ letter }) => {
    const found = /(\d{4}-\d{2}-\d{2}), (\d{2}:\d{2})/.exec(String(letter));
    const quote = found?.[0] ?? '';
    return {
      status: found && { value: 'interview', quote },
      interview: found && {
        type: 'technical',
        date: found[1],
        time: found[2],
        timezone: null,
        quote,
      },
      action: null,
    };
  },
  'answer.grade': ({ keyPoints, answer }) => ({
    ...compare(keyPoints as { number: number; text: string }[], String(answer)),
    advice: '',
  }),
  'interview.report': ({ turns, language }) => ({
    summary: summaries[String(language)] ?? summaries.English,
    turns: (
      turns as { position: number; keyPoints: { number: number; text: string }[]; answer: string }[]
    ).map(({ position, keyPoints, answer }) => {
      const { missed, grade } = compare(keyPoints, answer);
      return {
        position,
        grade,
        strength: null,
        missed,
        better: null,
        repeat: grade === 'forgot' || grade === 'hard',
      };
    }),
  }),
};
/** Prepared answers for the demo. Nothing leaves this computer and nothing is spent. */
export const demoProvider: AiProvider = {
  status: () => 'ready',
  generate: async ({ task, input }) => {
    const answer = answers[task as AiTaskId];
    if (!answer) throw new AiError('AI_NOT_CONFIGURED');
    // Long enough to see that work is going on.
    await new Promise((done) => setTimeout(done, 1200));
    return answer(JSON.parse(input) as Data);
  },
};
export const demoTasks = Object.keys(answers) as AiTaskId[];
