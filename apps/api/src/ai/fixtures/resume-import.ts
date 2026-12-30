export function resumeImportFixture(data: Record<string, unknown>) {
  const text = String(data.text);
  const [label, ...values] = text
    .split(/\n|:/)
    .map((part) => part.trim())
    .filter(Boolean);
  const value = values[0] ?? label;
  return {
    headline: null,
    facts: [
      {
        kind: 'skill',
        title: label,
        context: null,
        text: value,
        company: null,
        start: null,
        end: null,
        current: null,
        bullets: [],
      },
    ],
  };
}
