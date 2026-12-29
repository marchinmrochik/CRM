import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Catalog, StudyChoice } from '../../lib/preparation';

export const useCatalog = () =>
  useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('preparation/catalog') });
export const useStudyChoice = () =>
  useQuery({ queryKey: ['study'], queryFn: () => api<StudyChoice>('preparation/study') });
