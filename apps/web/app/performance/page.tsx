import { Suspense } from 'react';
import { PerformancePage } from '@/components/management/performance-page';

export default function Page() {
  return (
    <Suspense>
      <PerformancePage />
    </Suspense>
  );
}
