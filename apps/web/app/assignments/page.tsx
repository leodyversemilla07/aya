import { Suspense } from 'react';
import { AssignmentsPage } from '@/components/management/assignments-page';

export default function Page() {
  return (
    <Suspense>
      <AssignmentsPage />
    </Suspense>
  );
}
