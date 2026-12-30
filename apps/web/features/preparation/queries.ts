import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Catalog, PreparationOverview, StudyChoice, StudyState } from '../../lib/preparation';

export const overviewQuery = queryOptions({
  queryKey: ['preparation-overview'],
  queryFn: () => api<PreparationOverview>('preparation/overview'),
});
export const useCatalog = () =>
  useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('preparation/catalog') });
export const useStudyChoice = () =>
  useQuery({ queryKey: ['study'], queryFn: () => api<StudyChoice>('preparation/study') });
export const useStudyPlan = () =>
  useQuery({ queryKey: ['study-plan'], queryFn: () => api<StudyState>('preparation/plan') });
