/** Finds the lines "Status:", "Interview:" and "Action:" of a synthetic letter. */
export function messageReadFixture(data: Record<string, unknown>) {
  const lines = String(data.letter).split('\n');
  const find = (name: string) => lines.find((line) => line.startsWith(`${name}: `))?.trim();
  const status = find('Status');
  const interview = find('Interview');
  const action = find('Action');
  const [date, time] = interview?.slice('Interview: '.length).split(' ') ?? [];
  return {
    status: status ? { value: status.slice('Status: '.length).toLowerCase(), quote: status } : null,
    interview: interview
      ? { type: 'technical', date, time: time ?? null, timezone: null, quote: interview }
      : null,
    action: action ? { title: action.slice('Action: '.length), date: null, quote: action } : null,
  };
}
