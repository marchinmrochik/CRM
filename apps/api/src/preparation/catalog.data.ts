/** English, Russian and Ukrainian. */
export type Names = [string, string, string];
export interface SystemTechnology {
  key: string;
  names: Names;
}
export interface SystemDirection extends SystemTechnology {
  technologies: SystemTechnology[];
}
const same = (name: string): Names => [name, name, name];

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
      { key: 'html-css', names: ['HTML and CSS', 'HTML и CSS', 'HTML і CSS'] },
    ],
  },
  {
    key: 'devops',
    names: same('DevOps'),
    technologies: [
      {
        key: 'docker-kubernetes',
        names: ['Docker and Kubernetes', 'Docker и Kubernetes', 'Docker і Kubernetes'],
      },
      { key: 'ci-cd', names: same('CI/CD') },
      { key: 'terraform', names: same('Terraform') },
      { key: 'aws', names: same('AWS') },
      { key: 'azure', names: same('Azure') },
      { key: 'google-cloud', names: same('Google Cloud') },
      { key: 'linux-networks', names: ['Linux and networks', 'Linux и сети', 'Linux і мережі'] },
      { key: 'monitoring', names: ['Monitoring', 'Мониторинг', 'Моніторинг'] },
    ],
  },
  {
    key: 'qa',
    names: ['QA', 'Тестирование (QA)', 'Тестування (QA)'],
    technologies: [
      {
        key: 'manual-testing',
        names: ['Manual testing', 'Ручное тестирование', 'Ручне тестування'],
      },
      {
        key: 'test-automation-javascript',
        names: [
          'Test automation with JavaScript',
          'Автотесты на JavaScript',
          'Автотести на JavaScript',
        ],
      },
      {
        key: 'test-automation-python',
        names: ['Test automation with Python', 'Автотесты на Python', 'Автотести на Python'],
      },
      {
        key: 'test-automation-java',
        names: ['Test automation with Java', 'Автотесты на Java', 'Автотести на Java'],
      },
    ],
  },
  {
    key: 'data-ai',
    names: ['Data and AI', 'Данные и AI', 'Дані та AI'],
    technologies: [
      { key: 'sql-analytics', names: ['SQL and analytics', 'SQL и аналитика', 'SQL і аналітика'] },
      {
        key: 'data-engineering',
        names: ['Data engineering', 'Инженерия данных', 'Інженерія даних'],
      },
      {
        key: 'machine-learning',
        names: ['Machine learning', 'Машинное обучение', 'Машинне навчання'],
      },
      {
        key: 'llm-applications',
        names: ['LLM applications', 'Приложения с LLM', 'Застосунки з LLM'],
      },
    ],
  },
  {
    key: 'mobile',
    names: ['Mobile', 'Мобильная разработка', 'Мобільна розробка'],
    technologies: [
      { key: 'android-kotlin', names: same('Android (Kotlin)') },
      { key: 'ios-swift', names: same('iOS (Swift)') },
      { key: 'react-native', names: same('React Native') },
      { key: 'flutter', names: same('Flutter') },
    ],
  },
  {
    key: 'security',
    names: ['Security', 'Безопасность', 'Безпека'],
    technologies: [
      {
        key: 'application-security',
        names: ['Application security', 'Безопасность приложений', 'Безпека застосунків'],
      },
      {
        key: 'infrastructure-security',
        names: ['Infrastructure security', 'Безопасность инфраструктуры', 'Безпека інфраструктури'],
      },
      {
        key: 'penetration-testing',
        names: [
          'Penetration testing',
          'Тестирование на проникновение',
          'Тестування на проникнення',
        ],
      },
    ],
  },
];
/** Topics that are offered with every direction. */
export const systemSharedTopics: SystemTechnology[] = [
  { key: 'algorithms', names: ['Algorithms', 'Алгоритмы', 'Алгоритми'] },
  { key: 'databases', names: ['Databases', 'Базы данных', 'Бази даних'] },
  { key: 'apis-networks', names: ['APIs and networks', 'API и сети', 'API і мережі'] },
  { key: 'git', names: same('Git') },
  {
    key: 'system-design',
    names: ['System design', 'Проектирование систем', 'Проєктування систем'],
  },
  {
    key: 'behavioural',
    names: ['Behavioural questions', 'Поведенческие вопросы', 'Поведінкові запитання'],
  },
  { key: 'english', names: ['English', 'Английский язык', 'Англійська мова'] },
];
