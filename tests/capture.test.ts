// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureBookmark, captureScript, readCapture } from '../apps/web/lib/capture';

const origin = 'http://127.0.0.1:43170';
/** Runs the button on a page and returns what the app would get. */
function press(html: string, url = 'https://jobs.example.com/roles/1?utm=x#top') {
  document.documentElement.innerHTML = html;
  const open = vi.fn();
  const code = captureScript(origin);
  new Function('open', 'location', `window.open = open; ${code}`)(open, new URL(url));
  const [address, target, features] = open.mock.calls[0] as string[];
  expect([target, features]).toEqual(['_blank', 'noopener']);
  expect(address.startsWith(origin + '/applications#')).toBe(true);
  return readCapture(new URL(address).hash);
}
afterEach(() => {
  document.documentElement.innerHTML = '';
  getSelection()?.removeAllRanges();
});

describe('the browser button', () => {
  it('reads the structured data that sites publish for search engines', () => {
    const job = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'JobPosting',
          title: 'Senior Engineer',
          description: '<p>We need:</p><ul><li>React</li><li>Node.js</li></ul>',
          hiringOrganization: { '@type': 'Organization', name: 'Example Labs' },
          jobLocation: { address: { addressLocality: 'Warsaw', addressCountry: 'PL' } },
          jobLocationType: 'TELECOMMUTE',
        },
      ],
    };
    const found = press(
      `<body><h1>Cookie notice</h1><script type="application/ld+json">{broken</script>` +
        `<script type="application/ld+json">${JSON.stringify(job)}</script></body>`,
    );
    expect(found).toEqual({
      url: 'https://jobs.example.com/roles/1?utm=x',
      title: 'Senior Engineer',
      company: 'Example Labs',
      description: 'We need:\n- React\n- Node.js',
      location: 'Warsaw, PL',
      workMode: 'remote',
    });
  });
  it('reads a description that is escaped twice', () => {
    const job = { '@type': 'JobPosting', title: 'Role', description: '&lt;p&gt;Git&lt;/p&gt;' };
    const html = `<body><script type="application/ld+json">${JSON.stringify(job)}</script></body>`;
    expect(press(html)?.description).toBe('Git');
  });
  it('takes only the selected text from sites that forbid copying', () => {
    const html = `<body><h1>Role</h1><main id="text">Selected words</main></body>`;
    const url = 'https://www.linkedin.com/jobs/view/1';
    expect(press(html, url)).toEqual({ url });
    document.documentElement.innerHTML = html;
    const select = `getSelection().selectAllChildren(document.getElementById('text'));`;
    const open = vi.fn();
    new Function('open', 'location', `window.open = open; ${select} ${captureScript(origin)}`)(
      open,
      new URL(url),
    );
    expect(readCapture(new URL(open.mock.calls[0][0]).hash)).toEqual({
      url,
      description: 'Selected words',
    });
  });
  it('fits into one line of a bookmark', () => {
    const bookmark = captureBookmark(origin);
    expect(bookmark.startsWith('javascript:')).toBe(true);
    expect(bookmark).not.toMatch(/\s/);
    expect(() => new Function(decodeURIComponent(bookmark.slice(11)))).not.toThrow();
  });
});
describe('the address that fills the form', () => {
  const read = (value: unknown) => readCapture('#add=' + encodeURIComponent(JSON.stringify(value)));
  it('ignores everything that is not expected', () => {
    for (const hash of ['', '#other', '#add=', '#add=%', '#add=1', '#add=null'])
      expect(readCapture(hash)).toBeNull();
    expect(
      read({ url: 'javascript:alert(1)', workMode: 'anything', title: 5, applied: true }),
    ).toEqual({});
  });
  it('bounds every text', () => {
    expect(read({ title: 'x'.repeat(500) })?.title).toHaveLength(200);
  });
});
