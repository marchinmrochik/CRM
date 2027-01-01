import { api } from '../../lib/api';
import type { Question } from '../../lib/preparation';
import type { Locale } from '../../lib/translations';
import { button, element, field, heading, text, type Find, type Stage } from './stage';

export interface DemoVacancy {
  role: 'fullstack' | 'qa' | 'devops';
  title: string;
  company: string;
  url: string;
  text: string;
}
type Translate = (text: string, values?: Record<string, string | number>) => string;
export interface Scene {
  vacancies: DemoVacancy[];
  /** Addresses that the demo creates on its way, by role. They survive a reload of the page. */
  places: Record<string, string>;
  t: Translate;
  locale: Locale;
}
export interface DemoStep {
  chapter: string;
  text: string;
  play?: (stage: Stage, scene: Scene) => Promise<void>;
}
const of = ({ vacancies }: Scene, role: DemoVacancy['role']) =>
  vacancies.find((vacancy) => vacancy.role === role)!;

async function addVacancy(stage: Stage, scene: Scene, role: DemoVacancy['role']) {
  const { t } = scene;
  const vacancy = of(scene, role);
  if (!stage.has(field(t('Vacancy link (if there is one)'))))
    await stage.click(button(t('Quick add')));
  await stage.type(t('Vacancy link (if there is one)'), vacancy.url);
  await stage.type(t('Full job description'), vacancy.text);
}
async function fillAndSave(stage: Stage, scene: Scene, role: DemoVacancy['role']) {
  const { t } = scene;
  await stage.click(button(t('Send text to AI and suggest fields')));
  await stage.wait(
    () => ((field(t('Role title'))() as HTMLInputElement | null)?.value ? document.body : null),
    40,
  );
  await stage.show(field(t('Role title')));
  await stage.show(field(t('Company name')));
  await stage.click(button(t('Save application')));
  await stage.click(button(t('Open application')));
  await stage.wait(heading(of(scene, role).title));
  scene.places[role] = location.pathname;
}
async function suggestResume(stage: Stage, { t }: Scene) {
  await stage.click(button(t('Create tailored resume')));
  await stage.click(button(t('Create draft')));
  await stage.click(button(t('Suggest a tailored resume')));
  await stage.wait(heading(t('Suggested resume')), 40);
  await stage.show(heading(t('Suggested resume')));
}
/** The change of one fact of the profile, found by its title. */
const change =
  (title: string): Find =>
  () =>
    [...document.querySelectorAll<HTMLElement>('.proposal-row')].find(
      (row) => row.querySelector('strong')?.textContent?.trim() === title,
    );
async function publish(stage: Stage, scene: Scene, role: DemoVacancy['role']) {
  const { t } = scene;
  await stage.click(button(t('Replace draft with proposal')));
  await stage.click(button(t('Review and publish')));
  await stage.click(element('dialog[open] input[type="checkbox"]'));
  await stage.click(button(t('Publish version and PDF')));
  await stage.wait(heading(t('PDF readability')), 40);
  scene.places[`${role} resume`] = location.pathname;
}
async function send(stage: Stage, scene: Scene, role: DemoVacancy['role']) {
  const { t } = scene;
  await stage.click(button(t('Attach this PDF')));
  await stage.wait(heading(of(scene, role).title));
  await stage.choose(t('New status'), 'applied');
  await stage.click(button(t('Update status')));
}
/** Three key points of the question, so that the answer in the demo is a good one. */
async function answerTo(question: string) {
  const search = new URLSearchParams({ q: question.slice(0, 200) });
  const { items } = await api<{ items: Question[] }>(`preparation/questions?${search}`);
  return (items[0]?.keyPoints ?? []).slice(0, 3).join('. ');
}
const asked = element('.study-question h2');
const soon = (days: number, time = '') => {
  const day = new Date(Date.now() + days * 86400000);
  const local = new Date(day.getTime() - day.getTimezoneOffset() * 60000).toISOString();
  return time ? `${local.slice(0, 10)}T${time}` : local.slice(0, 10);
};
const profile = 'Profile';
const first = 'Vacancy 1: full stack';
const second = 'Vacancy 2: tester';
const third = 'Vacancy 3: DevOps';
const interview = 'The interview';
const training = 'Training';
const overview = 'The whole picture';

export const demoSteps: DemoStep[] = [
  {
    chapter: profile,
    text: 'This is Daniel Reed, an invented engineer. His profile keeps everything he has done: development, testing and infrastructure. Vacancies and resumes here are in English, as in most IT companies.',
    play: async (stage) => {
      await stage.go('/resume/profile');
      await stage.show(element('.resume-fact'));
    },
  },
  {
    chapter: profile,
    text: 'Every fact is confirmed by hand. A resume can use only confirmed facts, so nothing invented gets into it. Now three different vacancies will read this one profile.',
    play: (stage) => stage.show(element('.resume-fact', 4)),
  },
  {
    chapter: first,
    text: 'A vacancy can be added from any page: paste the link and the whole text of the advertisement.',
    play: (stage, scene) => addVacancy(stage, scene, 'fullstack'),
  },
  {
    chapter: first,
    text: 'AI reads the text and fills in the fields, and you check them. In the demo its answers are prepared in advance: nothing leaves this computer.',
    play: (stage, scene) => fillAndSave(stage, scene, 'fullstack'),
  },
  {
    chapter: first,
    text: 'This is the page of an application. Status, resume, letter, interviews, notes and history are all here.',
    play: (stage, { t }) => stage.show(heading(t('Interviews'))),
  },
  {
    chapter: first,
    text: 'Now the resume for this vacancy. AI takes the profile and suggests what to put first and how to say it.',
    play: suggestResume,
  },
  {
    chapter: first,
    text: 'Look at the changes. TypeScript, React and Node.js moved to the front, because the vacancy asks for them. Work at the hosting company is left out. Employers, dates and numbers stay as they were.',
    play: async (stage) => {
      await stage.show(change('Development'));
      await stage.rest(1500);
      await stage.show(change('Senior Full Stack Developer'));
    },
  },
  {
    chapter: first,
    text: 'A suggestion is only a suggestion. Every new text is a field: change it right here, and your wording goes into the resume.',
    play: async (stage, { t }) => {
      const name = t('Professional headline');
      await stage.type(
        t('Suggested text, can be changed: {name}', { name }),
        'Senior Full Stack Developer: TypeScript, React and Node.js',
      );
    },
  },
  {
    chapter: first,
    text: 'The vacancy also asks for payment systems. The profile has nothing about them, so it is shown as a gap and not invented.',
    play: (stage) => stage.show(element('.evidence-unsupported')),
  },
  {
    chapter: first,
    text: 'The suggestion is accepted, checked once more and published as a PDF. A published version never changes, so you always know what you sent.',
    play: (stage, scene) => publish(stage, scene, 'fullstack'),
  },
  {
    chapter: first,
    text: 'The app reads its own PDF the way a recruiting system does and shows which words of the vacancy it found.',
    play: (stage, { t }) => stage.show(heading(t('PDF readability'))),
  },
  {
    chapter: first,
    text: 'The PDF is attached, and the application is marked as sent.',
    play: (stage, scene) => send(stage, scene, 'fullstack'),
  },
  {
    chapter: second,
    text: 'The same person applies as a tester. The second vacancy is added in the same way.',
    play: async (stage, scene) => {
      await addVacancy(stage, scene, 'qa');
      await fillAndSave(stage, scene, 'qa');
    },
  },
  {
    chapter: second,
    text: 'Compare it with the first resume: testing tools are on top now, and the work as a test automation engineer stands above the newer job.',
    play: async (stage, scene) => {
      await suggestResume(stage, scene);
      await stage.click(button(scene.t('All proposed sections')));
      await stage.show(element('.proposal-grid details[open]'));
    },
  },
  {
    chapter: second,
    text: 'From the development job only the lines about tests, releases and reviews are left. Testing of mobile applications is a gap.',
    play: async (stage) => {
      await stage.show(change('Senior Full Stack Developer'));
      await stage.rest(1500);
      await stage.show(element('.evidence-unsupported'));
    },
  },
  {
    chapter: second,
    text: 'The second resume is published and sent.',
    play: async (stage, scene) => {
      await publish(stage, scene, 'qa');
      await send(stage, scene, 'qa');
    },
  },
  {
    chapter: third,
    text: 'The third vacancy is for a DevOps engineer.',
    play: async (stage, scene) => {
      await addVacancy(stage, scene, 'devops');
      await fillAndSave(stage, scene, 'devops');
    },
  },
  {
    chapter: third,
    text: 'Now Kubernetes, Terraform and AWS open the resume. The work as an administrator, which was left out before, is back with servers and monitoring.',
    play: async (stage, scene) => {
      await suggestResume(stage, scene);
      await stage.click(button(scene.t('All proposed sections')));
      await stage.show(element('.proposal-grid details[open]'));
    },
  },
  {
    chapter: third,
    text: 'The third resume is published and sent too.',
    play: async (stage, scene) => {
      await publish(stage, scene, 'devops');
      await send(stage, scene, 'devops');
    },
  },
  {
    chapter: third,
    text: 'One profile gave three resumes. Each of them can be opened again and used for a similar vacancy.',
    play: async (stage) => {
      await stage.go('/resume');
      await stage.show(element('main .panel', 0));
    },
  },
  {
    chapter: interview,
    text: 'The first company invites Daniel. The status changes, and the interview gets a date.',
    play: async (stage, { t, places }) => {
      await stage.go(places.fullstack);
      await stage.choose(t('New status'), 'interview');
      await stage.click(button(t('Update status')));
      await stage.click(button(t('New interview')));
      await stage.type(t('Scheduled date'), soon(5, '12:00'));
      await stage.click(button(t('Schedule interview')));
    },
  },
  {
    chapter: interview,
    text: 'Before the interview everything is on one page: time, requirements of the company, your own examples and questions to ask.',
    play: async (stage, { t }) => {
      await stage.click(button(t('Before the interview')));
      await stage.show(heading(t('My examples')));
    },
  },
  {
    chapter: training,
    text: 'The question bank is filled from the first start. One button chooses the topics for a full stack developer at the senior level.',
    play: async (stage, { t }) => {
      await stage.go('/preparation');
      await stage.click(button(t('Full stack, Senior')));
    },
  },
  {
    chapter: training,
    text: 'You name a date, and the app divides the questions into days and leaves time for repetition.',
    play: async (stage, { t }) => {
      await stage.click(button(t('Make a plan')));
      await stage.type(t('Be ready by'), soon(30));
      await stage.type(t('Minutes a day'), '40');
      await stage.type(t('How many questions to learn'), '60');
      await stage.click(button(t('Make a plan')));
      await stage.wait(button(t('Start studying')));
    },
  },
  {
    chapter: training,
    text: 'A study session: the question, your answer, then the key points. AI can compare them, but the final grade is yours.',
    play: async (stage, { t }) => {
      await stage.click(button(t('Start studying')));
      const question = (await stage.wait(asked)).textContent ?? '';
      await stage.type(t('Your answer (optional)'), await answerTo(question));
      await stage.click(button(t('Check with AI')));
      await stage.wait(element('.badge-approved'), 40);
      await stage.show(heading(t('Key points')));
    },
  },
  {
    chapter: training,
    text: 'The grade decides when the question comes back. What you know well returns later, what you forgot returns soon. This keeps the base in your head.',
    play: (stage, { t }) => stage.click(button(t('Good'))),
  },
  {
    chapter: training,
    text: 'A mock interview asks questions one by one and hides the key points until the end.',
    play: async (stage, { t }) => {
      await stage.go('/preparation/interview');
      await stage.choose(t('Length'), 0);
      await stage.click(button(t('Start interview')));
      const question = (await stage.wait(asked, 40)).textContent ?? '';
      await stage.type(t('Your answer'), await answerTo(question));
      await stage.click(button(t('Send answer')));
      await stage.wait(() => (asked()?.textContent === question ? null : asked()), 40);
      await stage.click(button(t('I do not know')));
    },
  },
  {
    chapter: training,
    text: 'After it comes the review: what was in the answer, what was missed, and which questions to study again.',
    play: async (stage, { t }) => {
      await stage.click(button(t('Finish interview')));
      await stage.click(button(t('Review with AI')));
      await stage.wait(element('.badge-approved, .badge-missed'), 40);
      await stage.show(heading(t('Key points')));
    },
  },
  {
    chapter: training,
    text: 'English is trained separately: calls with a recruiter, stories about your work and technical words. The cards about your work are made from the profile.',
    play: async (stage, { t }) => {
      await stage.go('/preparation/english');
      await stage.show(heading(t('My experience')));
    },
  },
  {
    chapter: interview,
    text: 'After the real interview you write down what was asked. These questions join your own bank.',
    play: async (stage, { t, places }) => {
      await stage.go(`${places.fullstack}/debrief`);
      await stage.type(t('Question'), t('How would you split a monolith into services?'));
      await stage.click(button(t('Save question')));
      await stage.show(text(t('How would you split a monolith into services?')));
    },
  },
  {
    chapter: overview,
    text: 'All applications are on the board. A card can be moved with the mouse or with the keyboard.',
    play: async (stage) => {
      await stage.go('/applications?view=board');
      await stage.rest(800);
    },
  },
  {
    chapter: overview,
    text: 'The statistics are counted from the statuses by themselves: how many replies, interviews and offers, and which resume works better.',
    play: async (stage, { t }) => {
      await stage.go('/applications/statistics');
      await stage.show(heading(t('Resume comparison')));
    },
  },
  {
    chapter: overview,
    text: 'The day starts here: the nearest interviews, applications that wait for a reply, and questions for today. That is the whole path. You can look around by yourself or leave the demo.',
    play: (stage) => stage.go('/today'),
  },
];
