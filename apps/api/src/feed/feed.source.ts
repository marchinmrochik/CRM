import { OperationError } from '../operation-error';
import { feedAddress } from './feed.domain';

export type FeedReader = (category: string, signal: AbortSignal) => Promise<string>;

const maxBytes = 5 * 1024 * 1024;
const unavailable = () =>
  new OperationError('FEED_NETWORK', 'The site did not answer. Check the connection.', true);
/** Asks only the fixed address of the public feed and sends nothing about the owner. */
export const readFeed =
  (request: typeof fetch = fetch): FeedReader =>
  async (category, signal) => {
    let response: Response;
    try {
      response = await request(feedAddress(category), {
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        headers: {
          Accept: 'application/rss+xml, application/xml, text/xml',
          'User-Agent': 'Mozilla/5.0 (compatible; JobHunt-CRM; personal use)',
        },
      });
    } catch {
      throw unavailable();
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429 || response.status >= 500) throw unavailable();
      throw new OperationError(
        'FEED_REFUSED',
        'The site refused the request. Turn the feed off or try tomorrow.',
        true,
        false,
      );
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for await (const chunk of response.body ?? []) {
        size += chunk.length;
        if (size > maxBytes) break;
        chunks.push(chunk);
      }
    } catch {
      throw unavailable();
    }
    if (size > maxBytes)
      throw new OperationError('FEED_SIZE', 'The answer of the site is too large.');
    return Buffer.concat(chunks).toString('utf8');
  };
