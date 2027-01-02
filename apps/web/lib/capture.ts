/**
 * A button of the browser that takes the vacancy from the page the owner is reading. It runs only
 * when the owner clicks it, reads only this page and opens the app in a new tab. The data stays
 * behind `#` in the address, so it never travels over the network.
 */
export interface Captured {
  url: string;
  title: string;
  company: string;
  description: string;
  location: string;
  workMode: string;
}
const mark = '#add=';
const limits: Record<keyof Captured, number> = {
  url: 2048,
  title: 200,
  company: 200,
  description: 60000,
  location: 5000,
  workMode: 10,
};
/** These sites forbid programs to copy their pages, so only the text that the owner selected is taken. */
const onlySelection = /(^|\.)(linkedin|indeed)\.[a-z.]+$/;

export const captureScript = (origin: string) => `(function () {
  var d = document, job = {};
  function walk(v) {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if ([].concat(v['@type'] || []).indexOf('JobPosting') >= 0 && !job.title) job = v;
    if (v['@graph']) walk(v['@graph']);
  }
  function plain(html) {
    try {
      var body = new DOMParser().parseFromString(String(html || ''), 'text/html').body;
      body.querySelectorAll('li').forEach(function (e) { e.prepend('- '); });
      body.querySelectorAll('br,p,li,div,h1,h2,h3,h4,tr').forEach(function (e) { e.append('\\n'); });
      return tidy(body.textContent);
    } catch (e) { return String(html || ''); }
  }
  function tidy(text) {
    return String(text || '').replace(/[ \\t\\u00a0]+/g, ' ').replace(/ ?\\n ?/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
  }
  function first(v) { return Array.isArray(v) ? v[0] : v; }
  var closed = ${onlySelection}.test(location.hostname);
  var selected = tidy(String(getSelection() || ''));
  if (!closed) d.querySelectorAll('script[type="application/ld+json"]').forEach(function (e) {
    try { walk(JSON.parse(e.textContent)); } catch (x) {}
  });
  var text = plain(job.description);
  if (/<[a-z][^>]*>/i.test(text)) text = plain(text);
  if (selected.length > 200 || closed) text = selected;
  if (!text && !closed) text = tidy((d.querySelector('main') || d.querySelector('article') || d.body).innerText);
  var h = closed ? null : d.querySelector('h1');
  var place = (first(job.jobLocation) || {}).address || {};
  var data = {
    url: location.href.split('#')[0],
    title: tidy(job.title || (h && h.innerText)).slice(0, 200),
    company: tidy((job.hiringOrganization || {}).name || (typeof job.hiringOrganization === 'string' ? job.hiringOrganization : '')).slice(0, 200),
    description: text.slice(0, 60000),
    location: typeof place === 'string' ? place : [place.addressLocality, first([].concat(place.addressCountry || [])) && (place.addressCountry.name || place.addressCountry)].filter(Boolean).join(', '),
    workMode: job.jobLocationType === 'TELECOMMUTE' ? 'remote' : ''
  };
  window.open(${JSON.stringify(origin + '/applications' + mark)} + encodeURIComponent(JSON.stringify(data)), '_blank', 'noopener');
})()`;
/** The address of the bookmark. */
export const captureBookmark = (origin: string) =>
  'javascript:' + encodeURIComponent(captureScript(origin).replace(/\n\s*/g, ' '));

/** Any page can open this address, so the values only fill a form that the owner checks. */
export function readCapture(hash: string): Partial<Captured> | null {
  if (!hash.startsWith(mark)) return null;
  try {
    const data: unknown = JSON.parse(decodeURIComponent(hash.slice(mark.length)));
    if (!data || typeof data !== 'object') return null;
    const found = Object.entries(limits).flatMap(([key, limit]) => {
      const value = (data as Record<string, unknown>)[key];
      return typeof value === 'string' && value.trim() ? [[key, value.trim().slice(0, limit)]] : [];
    });
    const captured = Object.fromEntries(found) as Partial<Captured>;
    if (!/^https?:\/\//i.test(captured.url ?? '')) delete captured.url;
    if (!['remote', 'hybrid', 'office'].includes(captured.workMode ?? '')) delete captured.workMode;
    return captured;
  } catch {
    return null;
  }
}
