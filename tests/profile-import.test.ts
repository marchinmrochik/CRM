import { it, expect } from 'vitest';
import { localProfile } from '../apps/api/src/profile-import';
import { resumeImport } from '../apps/api/src/ai/tasks/resume-import';
import { runAiTask } from '../apps/api/src/ai/runner';
import { fakeProvider } from '../apps/api/src/ai/providers/fake';

const source = [
  'Alex Morgan',
  'Senior Engineer',
  'alex@example.com',
  '+1 (202) 555-0133',
  'Address: 123 Example Street',
  'https://example.com/alex',
  'Skills: TypeScript',
  'Alex Morgan',
  'Address: 123 Example Street',
  'alex@example.com',
  'https://example.com/alex',
  '+1 (202) 555-0133',
  'Experience',
  'Example Studio',
  'Developer',
  '2023-02',
  'Present',
  'Created dashboards',
  'Tested releases',
].join('\n');
it('keeps periods of work and hides messengers and unlabelled addresses', () => {
  const kept = ['Experience', 'Orbit, developer', '03.2019 - 05.2021', '01.06.2021 - 01.02.2023'];
  const hidden = [
    'skype: ivan.dev',
    'Telegram @ivan_dev',
    'Україна, 01001, м. Київ, просп. Перемоги 37',
    '12 Main St, Springfield, IL 62704',
    '415 555 2671',
  ];
  const { reviewed } = localProfile(['Ivan Petrov', ...kept, ...hidden].join('\n'));
  expect(reviewed.split('\n')).toEqual(kept);
});
it('keeps contacts local even if repeated after a heading and sends only reviewed content to the provider', async () => {
  const preview = localProfile(source);
  expect(preview.contacts).toMatchObject({
    name: 'Alex Morgan',
    location: '123 Example Street',
    email: 'alex@example.com',
    phone: '+1 (202) 555-0133',
    website: 'https://example.com/alex',
  });
  let sent = '';
  await runAiTask(
    resumeImport,
    { text: source },
    {
      route: { provider: 'fake', model: '', fallback: null },
      contacts: {},
      providers: {
        fake: {
          ...fakeProvider,
          generate: async (request) => {
            sent = request.input;
            return fakeProvider.generate(request);
          },
        },
      },
      signal: new AbortController().signal,
      fallbackRule: 'ask',
    },
  );
  expect(sent).toContain('TypeScript');
  for (const text of [sent, preview.reviewed])
    expect(text).not.toMatch(/Alex|Morgan|example\.com|555|0133|Example Street/i);
  expect(preview.text).toBe(source);
});
it.each([
  ['Ім’я: Олена Рибак', 'Адреса: вул. Лісова 5', 'Навички: React'],
  ['Имя: Ольга Пример', 'Адрес: ул. Лесная 5', 'Навыки: React'],
])('removes local fields for %s', (name, location, skills) => {
  const preview = localProfile([name, location, skills, name, location].join('\n'));
  expect(preview.reviewed).toBe(skills);
  expect(preview.contacts.name).toBe(name.split(': ')[1]);
});
it('leaves unknown layouts for manual entry and rejects inventions and inconsistent dates', () => {
  expect(localProfile('Example Name\nUnknown header\nLong body').reviewed).toBe('');
  expect(resumeImport.input.safeParse({ text: 'alex@example.com' }).success).toBe(false);
  const good = {
    kind: 'experience',
    title: 'Developer',
    text: 'Created dashboards',
    context: null,
    company: 'Example Studio',
    start: '2023-02',
    end: null,
    current: 'Present',
    bullets: ['Tested releases'],
  };
  const result = resumeImport.output.parse({
    headline: 'CEO',
    facts: [
      good,
      { ...good, company: 'Not in resume' },
      { ...good, current: 'Developer' },
      { ...good, end: '2023-02' },
      { ...good, kind: 'skill' },
      { ...good, bullets: ['invented'] },
    ],
  });
  expect(resumeImport.check!(result, { text: source })).toEqual({ headline: null, facts: [good] });
});
