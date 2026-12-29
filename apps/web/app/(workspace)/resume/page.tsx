import { Suspense } from 'react';
import { ResumePage } from '../../../features/resume/resume-page';

export default function Page() {
  return (
    <Suspense>
      <ResumePage />
    </Suspense>
  );
}
