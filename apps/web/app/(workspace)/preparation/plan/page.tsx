import { Suspense } from 'react';
import { PlanPage } from '../../../../features/preparation/plan-page';

export default function Page() {
  return (
    <Suspense>
      <PlanPage />
    </Suspense>
  );
}
