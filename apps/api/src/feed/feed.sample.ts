import type { FeedReader } from './feed.source';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Invented vacancies in the form of the real feed, for the demo and for tests. */
const samples = [
  {
    id: 900001,
    title: 'Senior Full Stack Developer в Blue Harbor Labs, $4500–5500, віддалено',
    text: '<p>We build planning tools for small shipping companies.</p><ul><li>TypeScript, React and Node.js every day</li><li>PostgreSQL, Docker</li><li>English for calls with the team</li></ul>',
  },
  {
    id: 900002,
    title: 'Senior Frontend Engineer в Paper Kite, Inc., Київ, віддалено',
    text: '<p>A small product team looks for an engineer who cares about accessibility.</p><ul><li>React, TypeScript, Playwright</li><li>System design of a large interface</li></ul>',
  },
  {
    id: 900003,
    title: 'Junior Frontend Developer в Green Window, Львів',
    text: '<p>First job in development.</p><ul><li>HTML, CSS, JavaScript</li></ul>',
  },
  {
    id: 900004,
    title: 'Middle React Developer в Lucky Seven Games, від&nbsp;$3000, віддалено',
    text: '<p>Online casino platform.</p><ul><li>React, Redux</li></ul>',
  },
];
export const sampleFeed: FeedReader = async (category) => `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>${escape(category)}</title><language>uk</language>${samples
  .map(
    ({ id, title, text }) => `
<item><title>${escape(title)}</title><link>https://jobs.dou.ua/companies/example/vacancies/${id}/?utm_source=jobsrss</link><description>${escape(text)}</description><pubDate>${new Date().toUTCString()}</pubDate><guid>https://jobs.dou.ua/companies/example/vacancies/${id}/?1</guid></item>`,
  )
  .join('')}
</channel></rss>`;
