type Translate = (key: string, values?: Record<string, string | number>) => string;

export const formatPercent = (value: number | null) => (value === null ? '—' : `${value}%`);
export const formatDuration = (t: Translate, hours: number | null) =>
  hours === null ? '—' : t('{days} days', { days: (hours / 24).toFixed(1) });
