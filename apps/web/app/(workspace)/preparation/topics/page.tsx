import { Suspense } from 'react';
import { TopicsPage } from '../../../../features/preparation/topics-page';

export default function Page() {
  return (
    <Suspense>
      <TopicsPage />
    </Suspense>
  );
}
