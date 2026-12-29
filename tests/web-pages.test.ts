// @vitest-environment jsdom
import { createElement as h, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VacancyDialog } from '../apps/web/features/applications/vacancy-dialog';
import { SystemPage } from '../apps/web/features/settings/system-page';
import { api, ApiError, type Vacancy } from '../apps/web/lib/api';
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
describe('vacancy window', () => {
  const companies = [
    { id: 'active', name: 'Active Company', archived: false },
    { id: 'archived', name: 'Archived Company', archived: true },
  ];
  it('keeps the archived company of an edited vacancy', async () => {
    answers({ companies, 'vacancies/role': {} });
    const vacancy = {
      id: 'role',
      title: 'Role',
      description: 'Description',
      source: 'Manual',
      companyId: 'archived',
    } as Vacancy;
    mount(h(VacancyDialog, { vacancy, onClose: () => {} }));
    const company = (await screen.findByLabelText('Company')) as HTMLSelectElement;
    expect(company.value).toBe('archived');
    fireEvent.submit(company.form!);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        'vacancies/role',
        expect.objectContaining({ companyId: 'archived' }),
        'PATCH',
      ),
    );
  });
  it('offers only active companies for a new vacancy', async () => {
    answers({ companies });
    mount(h(VacancyDialog, { onClose: () => {} }));
    const company = (await screen.findByLabelText('Company')) as HTMLSelectElement;
    expect([...company.options].map((option) => option.value)).toEqual(['active']);
  });
});
