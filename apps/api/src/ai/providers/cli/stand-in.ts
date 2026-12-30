import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';

const maxBody = 2_000_000;
/**
 * Stands in for the AI service on this computer and returns the first request of a program. It
 * shows which tools the installed version offers to the model, without spending a real request.
 */
export async function firstRequest(
  start: (address: string, signal: AbortSignal) => Promise<unknown>,
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  let found: Record<string, unknown> | null = null;
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('error', () => undefined);
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBody) request.destroy();
      else chunks.push(chunk);
    });
    request.on('end', () => {
      found ??= modelRequest(Buffer.concat(chunks), request.headers['content-encoding']);
      // 426: no web sockets here, so the program uses an ordinary request at once.
      response.writeHead(request.method === 'POST' ? 400 : 426, {
        'Content-Type': 'application/json',
      });
      response.end('{"type":"error","error":{"type":"invalid_request_error","message":"check"}}');
      if (found) controller.abort();
    });
  });
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const { port } = server.address() as AddressInfo;
    await start(`http://127.0.0.1:${port}`, controller.signal).catch(() => undefined);
    return found;
  } finally {
    clearTimeout(timer);
    server.closeAllConnections();
    server.close();
  }
}
function modelRequest(body: Buffer, encoding?: string) {
  try {
    const plain =
      encoding === 'zstd'
        ? zstdDecompressSync(body, { maxOutputLength: maxBody })
        : encoding === 'gzip'
          ? gunzipSync(body, { maxOutputLength: maxBody })
          : body;
    const value = JSON.parse(plain.toString('utf8')) as Record<string, unknown>;
    return 'messages' in value || 'input' in value ? value : null;
  } catch {
    return null;
  }
}
