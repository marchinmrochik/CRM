'use client';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAction } from '../actions';
import { useConfirmLeave } from '../unsaved-changes';

export function useSignOut() {
  const client = useQueryClient();
  const confirmLeave = useConfirmLeave();
  const { error, run } = useAction();
  const signOut = async () => {
    if (!(await confirmLeave())) return;
    void run(async () => {
      await api('auth/logout', {});
      client.setQueryData(['auth'], { authenticated: false });
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
    });
  };
  return { error, signOut };
}
