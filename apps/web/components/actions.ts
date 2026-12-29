'use client';
import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale } from './locale';

export function useRefresh() {
  const client = useQueryClient();
  return useCallback(
    () => client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'auth' }),
    [client],
  );
}
/** Runs an action started by a button, then refreshes the data on the page. */
export function useAction() {
  const { t } = useLocale();
  const refresh = useRefresh();
  const [error, setError] = useState<Error | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Action failed.')));
    }
  };
  return { error, run };
}
