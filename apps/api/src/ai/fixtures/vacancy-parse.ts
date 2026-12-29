export function vacancyParseFixture(data: Record<string, unknown>) {
  const text = String(data.description);
  const field = (name: string) =>
    text
      .split('\n')
      .find((line) => line.startsWith(name + ': '))
      ?.slice(name.length + 2)
      .trim() || null;
  return {
    title: field('Title'),
    company: field('Company'),
    location: field('Location'),
    level: field('Level'),
    stack: ['React', 'TypeScript', 'PostgreSQL'].filter((item) => text.includes(item)),
    stopConditions: field('Required') ? [field('Required')] : [],
    workMode: /remote/i.test(text) ? 'remote' : null,
    salary: text.includes('4500 EUR/month')
      ? { amount: '4500', currency: 'EUR', period: 'month' }
      : null,
  };
}
