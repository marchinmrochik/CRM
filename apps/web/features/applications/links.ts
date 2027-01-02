export const applicationTabs = [
  'overview',
  'documents',
  'interviews',
  'vacancy',
  'history',
] as const;
export type ApplicationTab = (typeof applicationTabs)[number];

export const applicationHref = (id: string, tab: ApplicationTab = 'overview') =>
  `/applications/${id}${tab === 'overview' ? '' : `?tab=${tab}`}`;
