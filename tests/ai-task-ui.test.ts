// @vitest-environment jsdom
import { createElement as h } from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AiTaskStatus, useAiTask, type AiRun } from '../apps/web/components/ai-task';
import { api } from '../apps/web/lib/api';
vi.mock('../apps/web/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../apps/web/lib/api')>()),
  api: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(api).mockReset();
});
afterEach(cleanup);

const run = (value: Partial<AiRun>): AiRun => ({
  id: 'run',
  task: 'test',
  status: 'queued',
  result: null,
  shortened: null,
  message: null,
  canRetry: false,
  fallback: null,
  ...value,
});
function Feature({ latest }: { latest?: string }) {
  const ai = useAiTask<{ text: string }>('test', latest);
  return h(
    'div',
    null,
    h('button', { onClick: () => void ai.start('feature/start', { id: 1 }) }, 'Start'),
    h(AiTaskStatus, { ai, manual: 'Do it by hand.' }),
    ai.run?.result?.text,
  );
}
/** Answers by path; an array gives one answer per call and then repeats the last one. */
function mount(responses: Record<string, unknown>, latest?: string) {
  vi.mocked(api).mockImplementation((async (path: string) => {
    const value = responses[path];
    if (value === undefined) throw new Error(`Unexpected ${path}`);
    return Array.isArray(value) ? (value.length > 1 ? value.shift() : value[0]) : value;
  }) as typeof api);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(h(QueryClientProvider, { client, children: h(Feature, { latest }) }));
}
const ready = { test: { state: 'ready' } };

describe('AI task in the interface', () => {
  it.each([
    ['off', 'AI is off.'],
    ['not_configured', 'not set up'],
    ['worker_unavailable', 'Background work is stopped'],
  ])('says how to continue by hand when AI is %s', async (state, text) => {
    mount({ 'ai/tasks': { test: { state } } });
    const notice = await screen.findByText(/Do it by hand\./);
    expect(notice.textContent).toContain(text);
  });
  it('starts, waits and shows the result with a note about shortened text', async () => {
    mount({
      'ai/tasks': ready,
      'feature/start': run({}),
      'ai/runs/run': [
        run({ status: 'running' }),
        run({
          status: 'succeeded',
          result: { text: 'Prepared result' },
          shortened: { originalChars: 60000, sentChars: 20000 },
        }),
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByText(/AI is working/)).toBeTruthy();
    expect(await screen.findByText(/Prepared result/, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('20,000 of 60,000');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(api).toHaveBeenCalledWith('feature/start', { id: 1 });
  });
  it('cancels a run', async () => {
    mount(
      {
        'ai/tasks': ready,
        'ai/runs/run': run({ status: 'running' }),
        'ai/runs/run/cancel': run({ status: 'cancelled' }),
      },
      'run',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Cancelled. Nothing was changed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
  it('explains a failure and offers another try or the fallback provider', async () => {
    mount(
      {
        'ai/tasks': ready,
        'ai/runs/run': run({
          status: 'failed',
          message: 'AI did not answer in time. Try again or continue by hand.',
          canRetry: true,
          fallback: 'openai-api',
        }),
        'ai/runs/run/retry': run({ status: 'retrying' }),
      },
      'run',
    );
    expect(await screen.findByText(/did not answer in time.*Do it by hand/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try with OpenAI' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('ai/runs/run/retry', { fallback: 'openai-api' }),
    );
    expect(await screen.findByText(/will try again in a moment/)).toBeTruthy();
  });
  it('drops an outdated offer when the server refuses it', async () => {
    const failed = { status: 'failed', message: 'Request failed.', canRetry: true } as const;
    mount(
      {
        'ai/tasks': ready,
        'ai/runs/run': [run({ ...failed, fallback: 'openai-api' }), run(failed)],
      },
      'run',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Try with OpenAI' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Try with OpenAI' })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
  it('shows a failed request as an error', async () => {
    mount({ 'ai/tasks': ready, 'ai/runs/run': run({ status: 'running' }) }, 'run');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Unexpected');
  });
});
