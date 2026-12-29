import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Catalog, StudyChoice, StudyState } from '../../lib/preparation';

export const useCatalog = () =>
  useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('preparation/catalog') });
export const useStudyChoice = () =>
  useQuery({ queryKey: ['study'], queryFn: () => api<StudyChoice>('preparation/study') });
export const useStudyPlan = () =>
  useQuery({ queryKey: ['study-plan'], queryFn: () => api<StudyState>('preparation/plan') });
