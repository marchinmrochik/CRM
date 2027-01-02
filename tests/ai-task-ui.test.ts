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
const finished = vi.fn();
beforeEach(() => {
  vi.mocked(api).mockReset();
  finished.mockReset();
});
afterEach(cleanup);

const run = (value: Partial<AiRun>): AiRun => ({
  id: 'run',
  task: 'test',
  targetId: 'one',
  status: 'queued',
  result: null,
  provider: null,
  decisions: {},
  shortened: null,
  errorCode: null,
  message: null,
  canRetry: false,
  waitsUntil: null,
  fallback: null,
  ...value,
});
function Feature({ target }: { target: string }) {
  const ai = useAiTask<{ text: string }>('test', target, { onFinish: finished });
  return h(
    'div',
    null,
    h('button', { onClick: () => void ai.start('feature/start', { id: 1 }) }, 'Start'),
    h('button', { onClick: () => ai.open('older') }, 'Open older'),
    h(AiTaskStatus, { ai, manual: 'Do it by hand.' }),
    ai.run?.result?.text,
  );
}
const latest = (target = 'one') => `ai/runs?task=test&targetId=${target}`;
const tasks = { 'ai/tasks': { test: { state: 'ready' } } };
/** Answers by path; an array gives one answer per call and then repeats the last one. */
function mount(responses: Record<string, unknown>) {
  vi.mocked(api).mockImplementation((async (path: string) => {
    const value = { ...tasks, [latest()]: { run: null }, ...responses }[path];
    if (value === undefined) throw new Error(`Unexpected ${path}`);
    return Array.isArray(value) ? (value.length > 1 ? value.shift() : value[0]) : value;
  }) as typeof api);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = (target: string) =>
    h(QueryClientProvider, { client, children: h(Feature, { target }) });
  const { rerender } = render(page('one'));
  return { show: (target: string) => rerender(page(target)) };
}
const calls = (path: string) => vi.mocked(api).mock.calls.filter(([called]) => called === path);
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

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
  it('starts, waits, shows the result and reports the end once', async () => {
    const done = run({
      status: 'succeeded',
      result: { text: 'Prepared result' },
      shortened: { originalChars: 60000, sentChars: 20000 },
    });
    mount({ 'feature/start': run({}), 'ai/runs/run': [run({ status: 'running' }), done] });
    await click('Start');
    expect(await screen.findByText(/AI is working/)).toBeTruthy();
    expect(finished).not.toHaveBeenCalled();
    expect(await screen.findByText(/Prepared result/, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('20,000 of 60,000');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(api).toHaveBeenCalledWith('feature/start', { id: 1 });
    expect(finished.mock.calls).toEqual([[done]]);
    // The end of a run also ends its polling.
    const reads = calls('ai/runs/run').length;
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect(calls('ai/runs/run')).toHaveLength(reads);
    expect(finished).toHaveBeenCalledTimes(1);
  });
  it('shows a run that ended before the page was opened without reporting it again', async () => {
    mount({ [latest()]: { run: run({ status: 'succeeded', result: { text: 'Earlier' } }) } });
    expect(await screen.findByText(/Earlier/)).toBeTruthy();
    expect(finished).not.toHaveBeenCalled();
  });
  it('follows a run that was still working when the page was opened', async () => {
    mount({
      [latest()]: { run: run({ status: 'running' }) },
      'ai/runs/run': run({ status: 'failed', message: 'Request failed.' }),
    });
    await waitFor(() => expect(finished).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(calls(latest())).toHaveLength(1);
  });
  it('shows why a start was refused and clears it with the next try', async () => {
    mount({});
    await click('Start');
    expect((await screen.findByRole('alert')).textContent).toContain('Unexpected feature/start');
    vi.mocked(api).mockImplementation((async (path: string) =>
      path === 'ai/tasks' ? tasks[path] : run({ status: 'running' })) as typeof api);
    await click('Start');
    expect(await screen.findByText(/AI is working/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('shows only the state of the current target', async () => {
    const { show } = mount({
      [latest()]: { run: run({ status: 'succeeded', result: { text: 'First target' } }) },
      [latest('two')]: { run: null },
      'ai/runs/older': run({ id: 'older', status: 'succeeded', result: { text: 'Older run' } }),
    });
    await click('Open older');
    expect(await screen.findByText(/Older run/)).toBeTruthy();
    await click('Start');
    expect(await screen.findByRole('alert')).toBeTruthy();
    show('two');
    await waitFor(() => expect(calls(latest('two'))).toHaveLength(1));
    expect(screen.queryByText(/Older run|First target/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('keeps a late answer to a start with the target it was started for', async () => {
    let answer!: (value: AiRun) => void;
    const { show } = mount({
      [latest('two')]: { run: null },
      'feature/start': new Promise<AiRun>((resolve) => (answer = resolve)),
      'ai/runs/run': run({ status: 'running' }),
    });
    await click('Start');
    show('two');
    answer(run({ status: 'running' }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/AI is working/)).toBeNull();
    show('one');
    expect(await screen.findByText(/AI is working/)).toBeTruthy();
  });
  it('cancels a run', async () => {
    mount({
      [latest()]: { run: run({ status: 'running' }) },
      'ai/runs/run/cancel': run({ status: 'cancelled' }),
    });
    await click('Cancel');
    expect(await screen.findByText('Cancelled. Nothing was changed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(finished).toHaveBeenCalledTimes(1);
  });
  it('explains a failure and offers another try or the fallback provider', async () => {
    mount({
      [latest()]: {
        run: run({
          status: 'failed',
          message: 'AI did not answer in time. Try again or continue by hand.',
          canRetry: true,
          fallback: { id: 'new-provider', name: 'New Provider' },
        }),
      },
      'ai/runs/run/retry': run({ status: 'retrying' }),
    });
    expect(await screen.findByText(/did not answer in time.*Do it by hand/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    await click('Try with New Provider');
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('ai/runs/run/retry', {
        fallback: 'new-provider',
        later: false,
      }),
    );
    expect(await screen.findByText(/will try again in a moment/)).toBeTruthy();
  });
  it('waits for the limit after a click and says when it tries again', async () => {
    mount({
      [latest()]: {
        run: run({ status: 'failed', errorCode: 'AI_LIMIT', message: 'Limit.', canRetry: true }),
      },
      'ai/runs/run/retry': run({ status: 'retrying', waitsUntil: '2027-01-02T12:00:00.000Z' }),
    });
    await click('Repeat by itself when the limit opens');
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('ai/runs/run/retry', { fallback: null, later: true }),
    );
    expect(await screen.findByText(/will try again by itself: 2 Jan 2027.*by hand/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
  it('drops an outdated offer when the server refuses it', async () => {
    const failed = { status: 'failed', message: 'Request failed.', canRetry: true } as const;
    mount({
      [latest()]: [
        { run: run({ ...failed, fallback: { id: 'openai-api', name: 'OpenAI' } }) },
        { run: run(failed) },
      ],
    });
    await click('Try with OpenAI');
    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Try with OpenAI' })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
