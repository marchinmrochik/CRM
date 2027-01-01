/** English and Russian. */
export type Names = [string, string];
export interface SystemTechnology {
  key: string;
  names: Names;
}
export interface SystemDirection extends SystemTechnology {
  technologies: SystemTechnology[];
}
const same = (name: string): Names => [name, name];

/**
 * Entries that every workspace starts with. A key is permanent: it connects the entry with the
 * owner's changes and with exported questions. New entries are added to existing workspaces.
 */
export const systemDirections: SystemDirection[] = [
  {
    key: 'backend',
    names: same('Backend'),
    technologies: [
      { key: 'nodejs', names: same('Node.js') },
      { key: 'python', names: same('Python') },
      { key: 'csharp', names: same('C# (.NET)') },
      { key: 'java', names: same('Java') },
      { key: 'go', names: same('Go') },
      { key: 'php', names: same('PHP') },
    ],
  },
  {
    key: 'frontend',
    names: same('Frontend'),
    technologies: [
      { key: 'react', names: same('React') },
      { key: 'angular', names: same('Angular') },
      { key: 'vue', names: same('Vue') },
      { key: 'javascript', names: same('JavaScript') },
      { key: 'typescript', names: same('TypeScript') },
      { key: 'html-css', names: ['HTML and CSS', 'HTML и CSS'] },
    ],
  },
  {
    key: 'devops',
    names: same('DevOps'),
    technologies: [
      {
        key: 'docker-kubernetes',
        names: ['Docker and Kubernetes', 'Docker и Kubernetes'],
      },
      { key: 'ci-cd', names: same('CI/CD') },
      { key: 'terraform', names: same('Terraform') },
      { key: 'aws', names: same('AWS') },
      { key: 'azure', names: same('Azure') },
      { key: 'google-cloud', names: same('Google Cloud') },
      { key: 'linux-networks', names: ['Linux and networks', 'Linux и сети'] },
      { key: 'monitoring', names: ['Monitoring', 'Мониторинг'] },
    ],
  },
  {
    key: 'qa',
    names: ['QA', 'Тестирование (QA)'],
    technologies: [
      {
        key: 'manual-testing',
        names: ['Manual testing', 'Ручное тестирование'],
      },
      {
        key: 'test-automation-javascript',
        names: ['Test automation with JavaScript', 'Автотесты на JavaScript'],
      },
      {
        key: 'test-automation-python',
        names: ['Test automation with Python', 'Автотесты на Python'],
      },
      {
        key: 'test-automation-java',
        names: ['Test automation with Java', 'Автотесты на Java'],
      },
    ],
  },
  {
    key: 'data-ai',
    names: ['Data and AI', 'Данные и AI'],
    technologies: [
      { key: 'sql-analytics', names: ['SQL and analytics', 'SQL и аналитика'] },
      {
        key: 'data-engineering',
        names: ['Data engineering', 'Инженерия данных'],
      },
      {
        key: 'machine-learning',
        names: ['Machine learning', 'Машинное обучение'],
      },
      {
        key: 'llm-applications',
        names: ['LLM applications', 'Приложения с LLM'],
      },
    ],
  },
  {
    key: 'mobile',
    names: ['Mobile', 'Мобильная разработка'],
    technologies: [
      { key: 'android-kotlin', names: same('Android (Kotlin)') },
      { key: 'ios-swift', names: same('iOS (Swift)') },
      { key: 'react-native', names: same('React Native') },
      { key: 'flutter', names: same('Flutter') },
    ],
  },
  {
    key: 'security',
    names: ['Security', 'Безопасность'],
    technologies: [
      {
        key: 'application-security',
        names: ['Application security', 'Безопасность приложений'],
      },
      {
        key: 'infrastructure-security',
        names: ['Infrastructure security', 'Безопасность инфраструктуры'],
      },
      {
        key: 'penetration-testing',
        names: ['Penetration testing', 'Тестирование на проникновение'],
      },
    ],
  },
];
/** Topics that are offered with every direction. */
export const systemSharedTopics: SystemTechnology[] = [
  { key: 'algorithms', names: ['Algorithms', 'Алгоритмы'] },
  { key: 'databases', names: ['Databases', 'Базы данных'] },
  { key: 'apis-networks', names: ['APIs and networks', 'API и сети'] },
  { key: 'git', names: same('Git') },
  {
    key: 'system-design',
    names: ['System design', 'Проектирование систем'],
  },
  {
    key: 'behavioural',
    names: ['Behavioural questions', 'Поведенческие вопросы'],
  },
  { key: 'english', names: ['English', 'Английский язык'] },
];
