// @vitest-environment jsdom
import { createElement as h, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApplicationDetails } from '../apps/web/features/applications/application-details';
import { SystemPage } from '../apps/web/features/settings/system-page';
import { api, ApiError, type Application } from '../apps/web/lib/api';
vi.mock('../apps/web/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../apps/web/lib/api')>()),
  api: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(api).mockReset();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
});
afterEach(cleanup);
/** Requests without an answer stay pending; an error is thrown. */
function answers(responses: Record<string, unknown>) {
  vi.mocked(api).mockImplementation((async (path: string) => {
    const value = responses[path];
    if (value === undefined) return new Promise(() => {});
    if (value instanceof Error) throw value;
    return value;
  }) as typeof api);
}
function mount(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(h(QueryClientProvider, { client, children }));
}
describe('recent tasks in system activity', () => {
  it('does not call a list empty while it is loading', async () => {
    answers({});
    mount(h(SystemPage));
    expect(await screen.findByText('Loading tasks…')).toBeTruthy();
    expect(screen.queryByText('No tasks yet.')).toBeNull();
  });
  it('shows why the list is missing', async () => {
    answers({ operations: new ApiError('Service unavailable', 503) });
    mount(h(SystemPage));
    expect((await screen.findByRole('alert')).textContent).toContain('Service unavailable');
    expect(screen.queryByText('No tasks yet.')).toBeNull();
  });
  it('says so when there are no tasks', async () => {
    answers({ operations: [] });
    mount(h(SystemPage));
    expect(await screen.findByText('No tasks yet.')).toBeTruthy();
  });
});
describe('details of an application', () => {
  const application = {
    id: 'one',
    revision: 2,
    vacancy: { eligibility: 'unknown' },
    vacancySnapshot: { title: 'Role', company: 'Example', description: 'Text' },
  } as Application;
  const open = (changes: Partial<Application>) => {
    answers({ 'applications/one/details': {} });
    mount(h(ApplicationDetails, { application: { ...application, ...changes } }));
    fireEvent.click(screen.getByText('Edit details'));
  };
  it('corrects the advertisement until the application is sent', async () => {
    open({});
    const company = screen.getByLabelText('Company name') as HTMLInputElement;
    fireEvent.change(company, { target: { value: 'Example Labs' } });
    fireEvent.submit(company.form!);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        'applications/one/details',
        expect.objectContaining({
          revision: 2,
          vacancy: {
            title: 'Role',
            company: 'Example Labs',
            description: 'Text',
            eligibility: 'unknown',
          },
        }),
        'PATCH',
      ),
    );
  });
  it('leaves the advertisement of a sent application alone', () => {
    open({ submittedAt: '2027-01-02T10:00:00.000Z' });
    expect(screen.queryByLabelText('Company name')).toBeNull();
    expect(screen.getByLabelText('Source')).toBeTruthy();
  });
});
