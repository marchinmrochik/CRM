import type { z } from 'zod';
import type { profileSchema } from '../resume.domain';

/**
 * An invented person and invented companies. The three roles read the same profile in three ways,
 * which shows what tailoring changes and what it never changes: employers, dates and numbers.
 */
type Role = 'fullstack' | 'qa' | 'devops';
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
let bullet = 100;
const job = (
  number: number,
  title: string,
  company: string,
  start: string,
  end: string,
  ...texts: string[]
) => ({
  id: id(number),
  kind: 'experience' as const,
  title,
  context: '',
  text: '',
  approved: true,
  job: {
    company,
    start,
    end,
    current: !end,
    details: '',
    bullets: texts.map((text) => ({ id: id(bullet++), text })),
  },
});
const fact = (
  number: number,
  kind: 'summary' | 'skill' | 'education' | 'language',
  title: string,
  text: string,
  context = '',
) => ({ id: id(number), kind, title, context, text, approved: true });

export const demoProfile: z.input<typeof profileSchema> = {
  name: 'Daniel Reed',
  headline: 'Software Engineer',
  email: 'daniel.reed@example.com',
  phone: '',
  location: 'Lviv, Ukraine',
  website: '',
  facts: [
    fact(
      1,
      'summary',
      'Summary',
      'Software engineer with experience in web development, test automation and infrastructure.',
    ),
    fact(
      2,
      'skill',
      'Development',
      'TypeScript, JavaScript, React, Next.js, Node.js, NestJS, GraphQL, PostgreSQL, Redis',
    ),
    fact(3, 'skill', 'Testing', 'Playwright, Cypress, Jest, k6, Postman, test plans, regression'),
    fact(
      4,
      'skill',
      'Infrastructure',
      'Docker, Kubernetes, Terraform, AWS, GitLab CI, Linux, Prometheus, Grafana',
    ),
    job(
      5,
      'Senior Full Stack Developer',
      'Northwind Labs',
      '2021-03',
      '',
      'Built a booking platform with React, Next.js and NestJS for 120000 monthly users.',
      'Reduced API response time from 900 ms to 180 ms with PostgreSQL indexes and Redis caching.',
      'Moved deployments from manual scripts to Kubernetes with GitLab CI; releases went from monthly to daily.',
      'Introduced Playwright end-to-end tests that cover 40 critical scenarios.',
      'Mentored 3 developers and led code reviews.',
    ),
    job(
      6,
      'QA Automation Engineer',
      'Blue Harbor Software',
      '2018-02',
      '2021-02',
      'Created a Cypress and Jest test framework from scratch and automated 70% of regression testing.',
      'Cut the regression run from 3 days to 4 hours.',
      'Wrote test plans and tracked defects together with developers.',
      'Ran k6 load tests before every major release.',
    ),
    job(
      7,
      'Systems Administrator',
      'Green Valley Hosting',
      '2016-01',
      '2018-01',
      'Administered 60 Linux servers.',
      'Described infrastructure with Terraform on AWS.',
      'Set up monitoring with Prometheus and Grafana; incident detection fell from 30 minutes to 2 minutes.',
    ),
    fact(
      8,
      'education',
      'Computer Science',
      'Bachelor of Science in Computer Science.',
      'Lviv, 2011 - 2015',
    ),
    fact(9, 'language', 'English', 'Upper-intermediate, B2'),
  ],
};

interface DemoVacancy {
  /** Found in the title. It tells which prepared answer belongs to the vacancy. */
  mark: RegExp;
  title: string;
  company: string;
  level: string;
  stack: string[];
  salary: string;
  /** The factual lines of the profile that prove each requirement, by the numbers above. */
  requirements: { quote: string; facts: number[]; state?: 'partially_supported' }[];
  headline: { fact: number; text: string };
  /** Facts in their new order with their new wording. A fact that is left out stays in the profile. */
  blocks: [number, string][];
  letter: string;
}
export const demoVacancies: Record<Role, DemoVacancy> = {
  fullstack: {
    mark: /full stack/i,
    title: 'Senior Full Stack Developer',
    company: 'Orchid Travel',
    level: 'Senior',
    stack: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'GraphQL'],
    salary: '5500',
    requirements: [
      { quote: 'Strong TypeScript, React and Node.js', facts: [2, 5] },
      { quote: 'PostgreSQL and query optimisation', facts: [5] },
      { quote: 'Docker and CI/CD', facts: [4, 5] },
      { quote: 'GraphQL is a plus', facts: [2] },
      { quote: 'Experience with payment systems', facts: [] },
    ],
    headline: { fact: 5, text: 'Senior Full Stack Developer' },
    blocks: [
      [
        1,
        'Software engineer with experience in web development. Also covers test automation and infrastructure.',
      ],
      [2, 'TypeScript, React, Node.js, PostgreSQL, GraphQL, Next.js, NestJS, Redis, JavaScript'],
      [4, 'Docker, Kubernetes, GitLab CI, AWS'],
      [
        5,
        '• Built a booking platform with React, Next.js and NestJS for 120000 monthly users.\n• Reduced API response time from 900 ms to 180 ms: PostgreSQL query indexes and Redis caching.\n• Moved deployments to Kubernetes with GitLab CI; releases went from monthly to daily.\n• Mentored 3 developers and led code reviews.',
      ],
      [
        6,
        '• Created a Cypress and Jest test framework from scratch.\n• Cut the regression run from 3 days to 4 hours.',
      ],
      [8, 'Bachelor of Science in Computer Science.'],
      [9, 'Upper-intermediate, B2'],
    ],
    letter:
      'Hello,\n\nI build web products end to end with TypeScript, React and Node.js. At Northwind Labs I built a booking platform for 120000 monthly users and reduced API response time from 900 ms to 180 ms.\n\nI would be glad to talk about the tasks of your team.',
  },
  qa: {
    mark: /\bqa\b/i,
    title: 'Senior QA Automation Engineer',
    company: 'Maple Health',
    level: 'Senior',
    stack: ['Playwright', 'Cypress', 'TypeScript', 'k6', 'Postman'],
    salary: '3800',
    requirements: [
      { quote: 'UI test automation with Playwright or Cypress', facts: [3, 5, 6] },
      { quote: 'Test plans and regression testing', facts: [3, 6] },
      { quote: 'Load testing with k6', facts: [3, 6] },
      { quote: 'Tests in a CI pipeline', facts: [4, 5], state: 'partially_supported' },
      { quote: 'Testing of mobile applications', facts: [] },
    ],
    headline: { fact: 6, text: 'QA Automation Engineer' },
    blocks: [
      [
        1,
        'Software engineer with experience in test automation, supported by web development and infrastructure.',
      ],
      [3, 'Playwright, Cypress, k6, Postman, Jest, test plans, regression'],
      [
        6,
        '• Created a Cypress and Jest test framework from scratch and automated 70% of regression testing.\n• Cut the regression run from 3 days to 4 hours.\n• Ran k6 load tests before every major release.\n• Wrote test plans and tracked defects together with developers.',
      ],
      [
        5,
        '• Introduced Playwright end-to-end tests that cover 40 critical scenarios.\n• Moved deployments to GitLab CI; releases went from monthly to daily.\n• Led code reviews and mentored 3 developers.',
      ],
      [2, 'TypeScript, JavaScript, React, Node.js, PostgreSQL'],
      [8, 'Bachelor of Science in Computer Science.'],
      [9, 'Upper-intermediate, B2'],
    ],
    letter:
      'Hello,\n\nI automate testing of web products. At Blue Harbor Software I created a Cypress and Jest test framework from scratch, automated 70% of regression testing and cut the regression run from 3 days to 4 hours.\n\nI would be glad to talk about the tasks of your team.',
  },
  devops: {
    mark: /devops/i,
    title: 'DevOps Engineer',
    company: 'Falcon Logistics',
    level: 'Middle',
    stack: ['Kubernetes', 'Terraform', 'AWS', 'GitLab CI', 'Prometheus', 'Linux'],
    salary: '4700',
    requirements: [
      { quote: 'Kubernetes in production', facts: [4, 5] },
      { quote: 'Infrastructure as code with Terraform on AWS', facts: [4, 7] },
      { quote: 'GitLab CI pipelines', facts: [4, 5] },
      { quote: 'Monitoring with Prometheus and Grafana', facts: [4, 7] },
      { quote: 'On-call experience', facts: [] },
    ],
    headline: { fact: 4, text: 'Infrastructure Engineer: Kubernetes, Terraform, AWS' },
    blocks: [
      [
        1,
        'Software engineer with experience in infrastructure, with a background in web development and test automation.',
      ],
      [4, 'Kubernetes, Terraform, AWS, GitLab CI, Docker, Linux, Prometheus, Grafana'],
      [
        5,
        '• Moved deployments from manual scripts to Kubernetes with GitLab CI; releases went from monthly to daily.\n• Reduced API response time from 900 ms to 180 ms with PostgreSQL indexes and Redis caching.\n• Introduced Playwright end-to-end tests that cover 40 critical scenarios.',
      ],
      [
        7,
        '• Described infrastructure with Terraform on AWS.\n• Set up monitoring with Prometheus and Grafana; incident detection fell from 30 minutes to 2 minutes.\n• Administered 60 Linux servers.',
      ],
      [
        6,
        '• Ran k6 load tests before every major release.\n• Cut the regression run from 3 days to 4 hours.',
      ],
      [8, 'Bachelor of Science in Computer Science.'],
      [9, 'Upper-intermediate, B2'],
    ],
    letter:
      'Hello,\n\nI make releases fast and systems visible. At Northwind Labs I moved deployments from manual scripts to Kubernetes with GitLab CI, and releases went from monthly to daily. Before that I described infrastructure with Terraform on AWS.\n\nI would be glad to talk about the tasks of your team.',
  },
};
export const demoFactId = id;
/** The advertisement that the demo pastes into the app. */
export const vacancyText = ({ title, company, level, requirements, salary }: DemoVacancy) =>
  `${title}\n${company}\n\nLevel: ${level}\nWork: Remote\n\nRequirements:\n${requirements
    .map(({ quote }) => `- ${quote}`)
    .join('\n')}\n\nWe offer:\n- ${salary} EUR per month\n- Paid vacation`;

/** Applications from the last weeks, so that the board and the statistics have something to show. */
export const demoPast: {
  title: string;
  company: string;
  daysAgo: number;
  steps: ['responded' | 'interview' | 'offer' | 'rejected', number][];
}[] = [
  {
    title: 'React Developer',
    company: 'Blue Kite Studio',
    daysAgo: 24,
    steps: [
      ['responded', 21],
      ['interview', 16],
      ['rejected', 12],
    ],
  },
  { title: 'Node.js Developer', company: 'Quiet River', daysAgo: 19, steps: [['rejected', 14]] },
  {
    title: 'Frontend Engineer',
    company: 'Sunny Desk',
    daysAgo: 13,
    steps: [
      ['responded', 11],
      ['interview', 6],
    ],
  },
  { title: 'Platform Engineer', company: 'Iron Bridge', daysAgo: 9, steps: [] },
  { title: 'Web Developer', company: 'Paper Boat', daysAgo: 5, steps: [['responded', 3]] },
];
