'use client';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfirmDialog } from './confirm';
import { LocaleProvider } from './locale';
import { UnsavedChangesGuard } from './unsaved-changes';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <LocaleProvider>
      <UnsavedChangesGuard />
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
      <ConfirmDialog />
    </LocaleProvider>
  );
}
