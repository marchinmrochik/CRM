import { Suspense } from 'react';
import { QuestionsPage } from '../../../../features/preparation/questions-page';

export default function Page() {
  return (
    <Suspense>
      <QuestionsPage />
    </Suspense>
  );
}
