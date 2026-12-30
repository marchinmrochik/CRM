import { expect, it } from 'vitest';
import { verifyFacts } from '../apps/api/src/resume-verification';
import type { ResumeContent } from '../apps/api/src/resume.domain';

const job = {
  factId: 'source',
  kind: 'experience' as const,
  title: 'Developer',
  context: 'Northstar Labs · 2020-03 – Present',
  text: 'React.js, JavaScript, Node.js, PostgreSQL, C#, Kubernetes. 1,200 users. 12.5%. Bachelor of Science.',
};
const approved: ResumeContent = {
  headline: 'Developer',
  blocks: [job, { ...job, factId: 'other', context: 'Other · 2015', text: 'Python. 80 users.' }],
};
function inspect(text: string) {
  return verifyFacts(approved, { headline: '', blocks: [{ ...job, text }] });
}
it.each([
  'At Northstar Labs, ReactJS, JS, NodeJS, Postgres, k8s. 1 200 users. 12,5 %. B.Sc. March 2020 – Present',
  'Работал в Northstar Labs, март 2020 — по настоящее время. React, C#. 1 200 пользователей. 12,5%. Бакалавр.',
  'Працював у Northstar Labs, березень 2020 — дотепер. React.js, Kubernetes. 1 200 користувачів. 12,5 %. Бакалавр.',
  '03/2020, 03.2020, 2020, 2020-03',
])('accepts equivalent evidence in %s', (text) => expect(inspect(text)).toEqual([]));
it.each([
  'Worked at Fiction Corp, April 2020. MSc, Java. 80 users.',
  'Работал в компании Fiction Corp, апрель 2020. Магистр, Python. 80 пользователей.',
  'Працював у компанії Fiction Corp, квітень 2020. Магістр, C++. 80 користувачів.',
])('isolates five unsupported facts in %s', (text) => {
  expect(
    inspect(text)
      .map((i) => i.kind)
      .sort(),
  ).toEqual(['date', 'degree', 'employer', 'number', 'technology']);
});
it('checks changed headline, title, employer and a new unit even on a known number', () => {
  const issues = verifyFacts(approved, {
    headline: 'AWS',
    blocks: [{ ...job, title: 'PhD', context: 'Elsewhere · 2020-03 – Present', text: '1,200%' }],
  });
  expect(issues.map((i) => i.value)).toEqual(['AWS', 'PhD', '1,200%', 'Elsewhere']);
  expect(inspect('2020-04-10')).toMatchObject([{ kind: 'date' }]);
  expect(inspect('85% and 85%')).toMatchObject([{ kind: 'number', value: '85%' }]);
  expect(verifyFacts(approved, approved)).toEqual([]);
});

it('treats punctuation in approved employers literally', () => {
  const source = { ...job, context: 'A.B. Systems · 2020' };
  const check = (text: string) =>
    verifyFacts(
      { headline: '', blocks: [source] },
      { headline: '', blocks: [{ ...source, text }] },
    );
  expect(check('Worked at A.B. Systems.')).toEqual([]);
  expect(check('Worked at AxB. Systems.')).toMatchObject([{ kind: 'employer' }]);
});
