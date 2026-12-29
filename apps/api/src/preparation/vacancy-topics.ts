import { normalized } from './preparation.domain';

/** Words that name a built-in topic in a vacancy. Other topics are found by their own names. */
const words: Record<string, RegExp> = {
  nodejs: /node\.?\s?js|node|nest\.?js|express\.js/i,
  python: /python|django|fastapi|flask/i,
  csharp: /c#|c\s?sharp|(?:asp)?\.net(?: core)?/i,
  java: /java|spring boot|jvm/i,
  // "Go" is also an ordinary word, so only the language name next to other signs counts.
  go: /[Gg]olang|Go(?= (?:developer|engineer|backend|microservices|programming)|\s?[,/)])/,
  php: /php|laravel|symfony/i,
  react: /react(?:\.?js)?(?! native)|next\.?js/i,
  angular: /angular(?:\.?js)?/i,
  vue: /vue(?:\.?js)?|nuxt(?:\.?js)?/i,
  javascript: /javascript|js|es6/i,
  typescript: /typescript|ts/i,
  'html-css': /html5?|css3?|sass|scss/i,
  'docker-kubernetes': /docker|kubernetes|k8s|helm/i,
  'ci-cd': /ci\s?\/\s?cd|github actions|gitlab ci|jenkins/i,
  terraform: /terraform/i,
  aws: /aws|amazon web services/i,
  azure: /azure/i,
  'google-cloud': /google cloud|gcp/i,
  'linux-networks': /linux/i,
  monitoring: /prometheus|grafana|datadog|monitoring|мониторинг\p{L}*|моніторинг\p{L}*/iu,
  'manual-testing': /manual (?:testing|qa)|ручн\p{L}+ (?:тестирован|тестуван)\p{L}*/iu,
  'test-automation-javascript': /cypress|playwright|webdriverio/i,
  'test-automation-python': /pytest|robot framework/i,
  'test-automation-java': /selenide|testng|rest[ -]assured/i,
  'sql-analytics': /sql|power bi|tableau/i,
  'data-engineering': /data engineer(?:ing)?|airflow|apache spark|pyspark|dbt|etl/i,
  'machine-learning':
    /machine learning|pytorch|tensorflow|scikit-learn|машинн\p{L}+ обучени\p{L}*|машинн\p{L}+ навчанн\p{L}*/iu,
  'llm-applications': /llms?|langchain|rag|prompt engineering/i,
  'android-kotlin': /android|kotlin/i,
  'ios-swift': /ios|swift(?:ui)?/i,
  'react-native': /react native/i,
  flutter: /flutter|dart/i,
  'application-security': /application security|appsec|owasp/i,
  'infrastructure-security': /infrastructure security|cloud security|siem/i,
  'penetration-testing': /penetration test(?:ing|er)?|pentest(?:ing|er)?/i,
  algorithms: /algorithms?|data structures|алгоритм\p{L}*/iu,
  databases: /databases?|postgres(?:ql)?|mysql|mongodb|redis|баз\p{L}* дан\p{L}*/iu,
  'apis-networks': /restful|rest apis?|graphql|grpc|websockets?|tcp\/ip/i,
  git: /git/i,
  'system-design':
    /system design|microservices?|distributed systems|микросервис\p{L}*|мікросервіс\p{L}*/iu,
  english: /english|английск\p{L}*|англійськ\p{L}*/iu,
};
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** The match must be a whole word: "Java" is not a part of "JavaScript". */
const whole = (source: string, flags: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}_.])(?:${source})(?![\\p{L}\\p{N}_#+])`,
    flags.replace('u', '') + 'u',
  );

/** Topics that the text of a vacancy names, in the order of the catalog. */
export function topicsInText(
  text: string,
  technologies: readonly { id: string; key: string; names: readonly string[] }[],
) {
  return technologies
    .filter(({ key, names }) => {
      const known = words[key];
      const own = [...new Set(names.map(normalized))].map(escaped).join('|');
      return known ? whole(known.source, known.flags).test(text) : whole(own, 'i').test(text);
    })
    .map((technology) => technology.id);
}
/** The level that a job title names. */
export function levelInTitle(title: string) {
  if (/senior|\blead\b|principal|staff|architect|сеньор|старш/i.test(title))
    return 'senior' as const;
  if (/junior|trainee|intern\b|джун|младш|молодш/i.test(title)) return 'junior' as const;
  return 'middle' as const;
}
