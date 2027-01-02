import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';

export interface FeedItem {
  id: string;
  url: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  text: string;
  publishedAt: string | null;
  topics: string[];
}
export interface Feed {
  items: FeedItem[];
  passed: (Pick<FeedItem, 'id' | 'title' | 'company' | 'url'> & { reason: string | null })[];
  check: {
    status: string;
    at: string;
    error: string | null;
    result: {
      read: number;
      added: number;
      known: number;
      postponed: number;
      hidden: Record<string, number>;
    } | null;
  } | null;
  summary: {
    days: number;
    shown: number;
    taken: number;
    passed: { reason: string; count: number }[];
    worthless: boolean;
  };
}
export interface FeedRules {
  version: number;
  value: {
    enabled: boolean;
    categories: string[];
    remoteOnly: boolean;
    levels: string[];
    words: string;
    stopTitle: string;
    stopText: string;
  };
}
/** The same names as on jobs.dou.ua; `categories` in feed.domain.ts checks them. */
export const categories = [
  '.NET',
  'AI/ML',
  'Analyst',
  'Android',
  'Architect',
  'Big Data',
  'Blockchain',
  'C++',
  'Data Engineer',
  'Data Science',
  'DBA',
  'Design',
  'DevOps',
  'Embedded',
  'Engineering Manager',
  'Flutter',
  'Front End',
  'Golang',
  'Java',
  'Node.js',
  'PHP',
  'Product Manager',
  'Project Manager',
  'Python',
  'QA',
  'React Native',
  'Ruby',
  'Rust',
  'Salesforce',
  'Scala',
  'Security',
  'Support',
  'SysAdmin',
  'Unity',
  'iOS/macOS',
];
export const feedLevels = { junior: 'Junior', middle: 'Middle', senior: 'Senior', lead: 'Lead' };
export const passReasons: Record<string, string> = {
  stack: 'Other technologies',
  level: 'Wrong level',
  format: 'Wrong format or place',
  salary: 'Low salary',
  company: 'Not this company',
  duties: 'Not my kind of work',
  other: 'Another reason',
};
export const hiddenReasons: Record<string, string> = {
  format: 'not remote: {count}',
  level: 'another level: {count}',
  words: 'without your words: {count}',
  stop: 'with your stop words: {count}',
};
export const isChecking = (status?: string) =>
  ['queued', 'running', 'retrying'].includes(status ?? '');
export const useFeed = () =>
  useQuery({
    queryKey: ['feed'],
    queryFn: () => api<Feed>('feed'),
    refetchInterval: ({ state }) => (isChecking(state.data?.check?.status) ? 1500 : false),
  });
export const useFeedRules = () =>
  useQuery({
    queryKey: ['settings', 'application.feed'],
    queryFn: () => api<FeedRules>('settings/application.feed'),
  });
