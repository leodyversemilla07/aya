import { Suspense } from 'react';
import { ContractsPage } from '@/components/management/contracts-page';

export default function Page() {
  return (
    <Suspense>
      <ContractsPage />
    </Suspense>
  );
}
